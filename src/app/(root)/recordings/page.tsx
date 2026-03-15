"use client";

import LoaderUI from "@/components/LoaderUI";
import RecordingCard from "@/components/RecordingCard";
import { ScrollArea } from "@/components/ui/scroll-area";
import useGetCalls from "@/hooks/useGetCalls";
import { useUser } from "@clerk/nextjs";
import { CallRecording } from "@stream-io/video-react-sdk";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";

function RecordingsPage() {
  const { calls, isLoading } = useGetCalls();
  const { user } = useUser();
  const [recordings, setRecordings] = useState<CallRecording[]>([]);

  useEffect(() => {
    const fetchRecordings = async () => {
      if (!calls) return;

      try {
        // Get recordings for each call
        const callData = await Promise.all(
          calls.map(async (call) => {
            const { recordings } = await call.queryRecordings();
            return recordings.map((r) => ({ ...r, call }));
          })
        );

        const allRecordings = callData.flatMap((r) => r);

        setRecordings(allRecordings);
      } catch (error) {
        console.log("Error fetching recordings:", error);
      }
    };

    fetchRecordings();
  }, [calls]);

  const handleDelete = async (recording: CallRecording) => {
    try {
      const activeCall = (recording as any).call;
      if (!activeCall) return;
  
      await activeCall.deleteRecording(recording.url);
      toast.success("Recording deleted");
      setRecordings((prev) => prev.filter((r) => r.filename !== recording.filename));
    } catch (error) {
      console.log(error);
      toast.error("Failed to delete recording");
    }
  };

  if (isLoading) return <LoaderUI />;

  return (
    <div className="container max-w-7xl mx-auto p-6">
      {/* HEADER SECTION */}
      <h1 className="text-3xl font-bold">Recordings</h1>
      <p className="text-muted-foreground my-1">
        {recordings.length} {recordings.length === 1 ? "recording" : "recordings"} available
      </p>

      {/* RECORDINGS GRID */}

      <ScrollArea className="h-[calc(100vh-12rem)] mt-3">
        {recordings.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pb-6">
            {recordings.map((r) => (
              <RecordingCard
                key={r.end_time}
                recording={r}
                onDelete={
                  (r as any).call.state.createdBy?.id === user?.id
                    ? () => handleDelete(r)
                    : undefined
                }
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-[400px] gap-4">
            <p className="text-xl font-medium text-muted-foreground">No recordings available</p>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
export default RecordingsPage;
