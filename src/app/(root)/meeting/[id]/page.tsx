"use client";

import LoaderUI from "@/components/LoaderUI";
import MeetingRoom from "@/components/MeetingRoom";
import MeetingSetup from "@/components/MeetingSetup";
import useGetCallById from "@/hooks/useGetCallById";
import { useUser } from "@clerk/nextjs";
import { StreamCall, StreamTheme } from "@stream-io/video-react-sdk";
import { useParams, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import toast from "react-hot-toast";

function MeetingPage() {
  const { id } = useParams();
  const { isLoaded } = useUser();
  const { call, isCallLoading } = useGetCallById(id);
  const router = useRouter();

  const [isSetupComplete, setIsSetupComplete] = useState(false);

  useEffect(() => {
    if (!call) return;

    // Listen for when the meeting ends for everyone (e.g. host ends call)
    const handleCallEnded = () => {
      router.push("/");
      toast.error("Meeting Ended by Host");
    };

    const unsubscribeEnded = call.on("call.ended", handleCallEnded);
    const unsubscribeSessionEnded = call.on("call.session_ended", handleCallEnded);

    return () => {
      unsubscribeEnded();
      unsubscribeSessionEnded();
    };
  }, [call, router]);

  if (!isLoaded || isCallLoading) return <LoaderUI />;

  if (!call) {
    return (
      <div className="h-screen flex items-center justify-center">
        <p className="text-2xl font-semibold">Meeting not found</p>
      </div>
    );
  }

  return (
    <StreamCall call={call}>
      <StreamTheme>
        {!isSetupComplete ? (
          <MeetingSetup onSetupComplete={() => setIsSetupComplete(true)} />
        ) : (
          <MeetingRoom />
        )}
      </StreamTheme>
    </StreamCall>
  );
}
export default MeetingPage;
