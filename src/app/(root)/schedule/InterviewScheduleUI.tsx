import { useStreamVideoClient } from "@stream-io/video-react-sdk";
import { useUser } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import toast from "react-hot-toast";
import { Doc, Id } from "../../../../convex/_generated/dataModel";

type Interview = Doc<"interviews"> & {
  candidate: Doc<"users"> | undefined;
  interviewers: Doc<"users">[];
};

import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import UserInfo from "@/components/UserInfo";
import {
  Loader2Icon,
  Trash2Icon,
  XIcon,
  CalendarIcon,
  ClockIcon,
  AlertCircleIcon,
  LinkIcon,
  CopyIcon,
  CheckIcon,
  PlayIcon,
  CheckCircle2Icon,
  XCircleIcon,
  MessageSquareIcon,
} from "lucide-react";
import CustomCalendar from "@/components/ui/CustomCalendar";
import { INTERVIEW_CATEGORY } from "@/constants";
import { groupInterviews } from "@/lib/utils";
import { format, formatDistanceToNow, isBefore } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import CommentDialog from "@/components/CommentDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function InterviewScheduleUI() {
  const client = useStreamVideoClient();
  const deleteInterview = useMutation(api.interviews.deleteInterview);
  const startInterview = useMutation(api.interviews.startInterview);
  const updateStatus = useMutation(api.interviews.updateInterviewStatus);
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Use getAllInterviews which returns enriched interview objects
  const interviews = useQuery(api.interviews.getAllInterviews) ?? [];
  const users = useQuery(api.users.getUsers) ?? [];
  const createInterview = useMutation(api.interviews.createInterview);

  const candidates = users?.filter((u) => u.role === "candidate");
  const interviewers = users?.filter((u) => u.role === "interviewer");
  
  const [copiedLinks, setCopiedLinks] = useState<Record<string, boolean>>({});

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    date: new Date(),
    time: "09:00",
    candidateId: "",
    interviewerIds: user?.id ? [user.id] : [],
  });


  const scheduleMeeting = async () => {
    if (!client || !user) return;
    
    // 1. Validate that a title is provided
    if (!formData.title.trim()) {
      toast.error("Please provide a title for the interview");
      return;
    }

    // 2. Validate that a time is provided
    if (!formData.time) {
      toast.error("Please provide a valid time");
      return;
    }

    if (!formData.candidateId || formData.interviewerIds.length === 0) {
      toast.error("Please select both candidate and at least one interviewer");
      return;
    }

    setIsCreating(true);

    try {
      const { title, description, date, time, candidateId, interviewerIds } = formData;
      const [hours, minutes] = time.split(":");
      const meetingDate = new Date(date);
      meetingDate.setHours(parseInt(hours), parseInt(minutes), 0);

      // Guard against invalid date objects
      if (isNaN(meetingDate.getTime())) {
        toast.error("Invalid date or time selected");
        return;
      }

      // 3. Fallback for crypto.randomUUID in non-secure environments (like local IP testing)
      const id = typeof crypto.randomUUID === "function" 
        ? crypto.randomUUID() 
        : Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      
      const call = client.call("default", id);

      await call.getOrCreate({
        data: {
          starts_at: meetingDate.toISOString(),
          custom: {
            description: title,
            additionalDetails: description,
          },
        },
      });

      const interviewPayload: Parameters<typeof createInterview>[0] = {
        title,
        startTime: meetingDate.getTime(),
        status: "upcoming",
        streamCallId: id,
        candidateId,
        interviewerIds,
      };

      if (description.trim()) {
        interviewPayload.description = description.trim();
      }

      await createInterview(interviewPayload);

      setOpen(false);
      toast.success("Meeting scheduled successfully!");

      // Reset form
      setFormData({
        title: "",
        description: "",
        date: new Date(),
        time: "09:00",
        candidateId: "",
        interviewerIds: user?.id ? [user.id] : [],
      });
    } catch (error) {
      console.error("Error scheduling meeting:", error);
      const errorMessage = error instanceof Error ? error.message : "An unexpected error occurred";
      toast.error(`Failed to schedule meeting: ${errorMessage}`);
    } finally {
      setIsCreating(false);
    }
  };

  const addInterviewer = (interviewerId: string) => {
    if (!formData.interviewerIds.includes(interviewerId)) {
      setFormData((prev) => ({
        ...prev,
        interviewerIds: [...prev.interviewerIds, interviewerId],
      }));
    }
  };

  const removeInterviewer = (interviewerId: string) => {
    if (interviewerId === user?.id) return;
    setFormData((prev) => ({
      ...prev,
      interviewerIds: prev.interviewerIds.filter((id) => id !== interviewerId),
    }));
  };

  const selectedInterviewers = interviewers.filter((i) =>
    formData.interviewerIds.includes(i.clerkId)
  );

  const availableInterviewers = interviewers.filter(
    (i) => !formData.interviewerIds.includes(i.clerkId)
  );

  const handleStartMeeting = async (interview: (typeof interviews)[number]) => {
    try {
      if (!client) {
        toast.error("Stream client not ready");
        return;
      }

      // First update the interview status in the database
      await startInterview({ id: interview._id });

      // Then join the call
      const call = client.call("default", interview.streamCallId);
      await call.join();

      // Redirect to the meeting page
      window.location.href = `/meeting/${interview.streamCallId}`;
    } catch (error) {
      console.error(error);
      toast.error("Failed to start meeting");
    }
  };

  const handleStatusUpdate = async (interviewId: Id<"interviews">, status: string) => {
    try {
      await updateStatus({ id: interviewId, status });
      toast.success(`Interview marked as ${status}`);
    } catch (error) {
      toast.error("Failed to update status");
    }
  };

  const getMeetingLink = (streamCallId: string) => {
    return `${window.location.origin}/meeting/${streamCallId}`;
  };

  const copyMeetingLink = (streamCallId: string) => {
    const meetingLink = getMeetingLink(streamCallId);
    navigator.clipboard.writeText(meetingLink)
      .then(() => {
        setCopiedLinks({ ...copiedLinks, [streamCallId]: true });
        toast.success("Meeting link copied to clipboard");
        
        // Reset the copied status after 3 seconds
        setTimeout(() => {
          setCopiedLinks((prev) => ({ ...prev, [streamCallId]: false }));
        }, 3000);
      })
      .catch(() => {
        toast.error("Failed to copy meeting link");
      });
  };

  // Group interviews for display
  const groupedInterviews = groupInterviews(interviews);

  return (
    <div className="container max-w-7xl mx-auto p-6 space-y-8">
      <div className="flex items-center justify-between">
        {/* HEADER INFO */}
        <div>
          <h1 className="text-3xl font-bold">Interviews</h1>
          <p className="text-xl text-muted-foreground mt-1">Schedule and manage interviews</p>
        </div>

        {/* DIALOG */}


        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="lg">Schedule Interview</Button>
          </DialogTrigger>

          <DialogContent className="sm:max-w-[500px] h-[calc(100vh-200px)] overflow-auto">
            <DialogHeader>
              <DialogTitle>Schedule Interview</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {/* INTERVIEW TITLE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Title</label>
                <Input
                  placeholder="Interview title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              {/* INTERVIEW DESC */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Description</label>
                <Textarea
                  placeholder="Interview description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                />
              </div>

              {/* CANDIDATE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Candidate</label>
                <Select
                  value={formData.candidateId}
                  onValueChange={(candidateId) => setFormData({ ...formData, candidateId })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select candidate" />
                  </SelectTrigger>
                  <SelectContent>
                    {candidates.map((candidate) => (
                      <SelectItem key={candidate.clerkId} value={candidate.clerkId}>
                        <UserInfo user={candidate} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* INTERVIEWERS */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Interviewers</label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {selectedInterviewers.map((interviewer) => (
                    <div
                      key={interviewer.clerkId}
                      className="inline-flex items-center gap-2 bg-secondary px-2 py-1 rounded-md text-sm"
                    >
                      <UserInfo user={interviewer} />
                      {interviewer.clerkId !== user?.id && (
                        <button
                          onClick={() => removeInterviewer(interviewer.clerkId)}
                          className="hover:text-destructive transition-colors"
                        >
                          <XIcon className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {availableInterviewers.length > 0 && (
                  <Select onValueChange={addInterviewer}>
                    <SelectTrigger>
                      <SelectValue placeholder="Add interviewer" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableInterviewers.map((interviewer) => (
                        <SelectItem key={interviewer.clerkId} value={interviewer.clerkId}>
                          <UserInfo user={interviewer} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* DATE & TIME */}
              <div className="flex gap-4">
                {/* CALENDAR */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">Date</label>
                  <CustomCalendar
                    selectedDate={formData.date}
                    onSelect={(date) => setFormData({ ...formData, date })}
                  />
                </div>

                {/* TIME */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">Time</label>
                  <Input
                    type="time"
                    value={formData.time}
                    onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                  />
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="flex justify-end gap-3 pt-4">
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={scheduleMeeting} disabled={isCreating}>
                  {isCreating ? (
                    <>
                      <Loader2Icon className="mr-2 size-4 animate-spin" />
                      Scheduling...
                    </>
                  ) : (
                    "Schedule Interview"
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {!interviews ? (
        <div className="flex justify-center py-12">
          <Loader2Icon className="size-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-8">
          {INTERVIEW_CATEGORY.map(
            (category) =>
              groupedInterviews[category.id]?.length > 0 && (
                <section key={category.id}>
                  {/* CATEGORY TITLE */}
                  <div className="flex items-center gap-2 mb-4">
                    <h2 className="text-xl font-semibold">{category.title}</h2>
                    <Badge variant={category.variant}>{groupedInterviews[category.id].length}</Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {groupedInterviews[category.id].map((interview: Interview) => {
                      const candidate = interview.candidate;
                      const interviewers = interview.interviewers || [];
                      const startTime = new Date(interview.startTime);
                      const actualStartTime = interview.actualStartTime ? new Date(interview.actualStartTime) : null;
                      const isCandidate = user?.id === interview.candidateId;
                      const isInterviewer = interview.interviewerIds.includes(user?.id || "");
                      const isStartedEarly = interview.isStarted === true && actualStartTime && isBefore(actualStartTime, startTime);
                      const timeDiff = actualStartTime ? formatDistanceToNow(actualStartTime, { addSuffix: true }) : "";
                      const isCopied = copiedLinks[interview.streamCallId] || false;
                      const meetingLink = getMeetingLink(interview.streamCallId);

                      return (
                        <div key={interview._id} className="group relative">
                          <Card className={`hover:shadow-md transition-all ${isStartedEarly && isCandidate ? "border-red-400 bg-red-50" : ""}`}>
                            {isStartedEarly && isCandidate && (
                              <div className="bg-red-500 text-white px-4 py-2 font-medium flex items-center rounded-t-md">
                                <AlertCircleIcon className="h-5 w-5 mr-2" />
                                Meeting started early! Join now.
                              </div>
                            )}

                            <CardHeader className="p-4">
                              <div className="flex items-center justify-between">
                                {/* Delete Button - Only visible if managing */}
                                {isInterviewer && (
                                  <div className="absolute top-2 right-2 z-10">
                                   <Dialog>
                                      <DialogTrigger asChild>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                        >
                                          <Trash2Icon className="h-4 w-4" />
                                        </Button>
                                      </DialogTrigger>
                                      <DialogContent className="max-w-sm">
                                        <DialogHeader>
                                          <DialogTitle>Delete Interview?</DialogTitle>
                                        </DialogHeader>
                                        <p className="text-sm text-muted-foreground">
                                          Are you sure you want to delete this interview? This action is irreversible.
                                        </p>
                                        <div className="flex justify-end gap-2 pt-4">
                                          <DialogTrigger asChild>
                                            <Button variant="outline">Cancel</Button>
                                          </DialogTrigger>
                                          <Button 
                                            variant="destructive" 
                                            onClick={async () => {
                                              try {
                                                await deleteInterview({ id: interview._id });
                                                toast.success("Interview deleted");
                                              } catch (error) {
                                                toast.error("Failed to delete interview");
                                              }
                                            }}
                                          >
                                            Delete
                                          </Button>
                                        </div>
                                      </DialogContent>
                                    </Dialog>
                                  </div>
                                )}
                              </div>

                              {/* Candidate Info */}
                              {candidate && (
                                <div className="flex items-center gap-3">
                                  <Avatar className="h-10 w-10">
                                    <AvatarImage src={candidate.image} />
                                    <AvatarFallback>{candidate.name?.charAt(0)}</AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <CardTitle className="text-base">{candidate.name}</CardTitle>
                                    <p className="text-sm text-muted-foreground">{interview.title}</p>
                                  </div>
                                </div>
                              )}

                              {/* Interviewers Info */}
                              {interviewers.length > 0 && (
                                <div className="mt-2 flex flex-wrap items-center gap-2 ml-14">
                                  {interviewers.map((interviewer) => (
                                    <div key={interviewer._id} className="flex items-center gap-2 text-sm text-muted-foreground">
                                      <Avatar className="h-6 w-6">
                                        <AvatarImage src={interviewer.image} />
                                        <AvatarFallback>{interviewer.name?.charAt(0)}</AvatarFallback>
                                      </Avatar>
                                      <span className="text-xs">{interviewer.name}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </CardHeader>

                            <CardContent className="p-4">
                              <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
                                <div className="flex items-center gap-1">
                                  <CalendarIcon className="h-4 w-4" />
                                  {format(startTime, "MMM dd")}
                                </div>
                                <div className="flex items-center gap-1">
                                  <ClockIcon className="h-4 w-4" />
                                  {format(startTime, "hh:mm a")}
                                </div>

                                {/* Show meeting status badge */}
                                {interview.status === "completed" || interview.status === "succeeded" || interview.status === "failed" ? (
                                  <Badge 
                                    variant="secondary" 
                                    className="ml-auto"
                                  >
                                    Meeting Ended
                                  </Badge>
                                ) : interview.isStarted && (
                                  <Badge 
                                    variant={isStartedEarly ? "destructive" : "success"} 
                                    className="ml-auto"
                                  >
                                    Meeting Started
                                  </Badge>
                                )}
                              </div>
                              
                              {/* Show notification if meeting started early */}
                              {isStartedEarly && actualStartTime && (
                                <div className="mt-2 text-sm text-red-600 flex items-center">
                                  <AlertCircleIcon className="h-4 w-4 mr-1" />
                                  <span>Started {timeDiff} ({format(actualStartTime, "hh:mm a")})</span>
                                </div>
                              )}

                              {/* Meeting Link Section */}
                              {(interview.isStarted || interview.status === "in-progress") && 
                              !["completed", "succeeded", "failed"].includes(interview.status) && (
                                <div className="mt-3 pt-3 border-t flex items-center justify-between">
                                  <div className="text-sm font-medium flex items-center">
                                    <LinkIcon className="h-4 w-4 mr-2" />
                                    Meeting Link:
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button 
                                            variant="outline" 
                                            size="sm" 
                                            className="h-8"
                                            onClick={() => copyMeetingLink(interview.streamCallId)}
                                          >
                                            {isCopied ? (
                                              <>
                                                <CheckIcon className="h-3.5 w-3.5 mr-1" />
                                                Copied
                                              </>
                                            ) : (
                                              <>
                                                <CopyIcon className="h-3.5 w-3.5 mr-1" />
                                                Copy
                                              </>
                                            )}
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>
                                          <p>Copy meeting link to share</p>
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                    
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button variant="outline" size="sm" className="h-8">
                                          <LinkIcon className="h-3.5 w-3.5 mr-1" />
                                          Share
                                        </Button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent>
                                        <DropdownMenuItem onClick={() => {
                                          window.open(`mailto:?subject=Meeting Link for ${interview.title}&body=Join the meeting using this link: ${meetingLink}`, "_blank");
                                        }}>
                                          Share via Email
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => {
                                          window.open(`https://wa.me/?text=Join the meeting using this link: ${meetingLink}`, "_blank");
                                        }}>
                                          Share via WhatsApp
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => {
                                          copyMeetingLink(interview.streamCallId);
                                        }}>
                                          Copy Link
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                </div>
                              )}
                            </CardContent>

                            <CardFooter className="p-4 pt-0 flex flex-col gap-3">
                              {/* Show different buttons based on interview status and user role */}
                              {interview.status === "completed" && isInterviewer && (
                                <div className="flex gap-2 w-full">
                                  <Button
                                    className="flex-1 bg-green-600 hover:bg-green-700"
                                    onClick={() => handleStatusUpdate(interview._id, "succeeded")}
                                  >
                                    <CheckCircle2Icon className="h-4 w-4 mr-2" />
                                    Pass
                                  </Button>
                                  <Button
                                    className="flex-1 bg-red-600 hover:bg-red-700"
                                    onClick={() => handleStatusUpdate(interview._id, "failed")}
                                  >
                                    <XCircleIcon className="h-4 w-4 mr-2" />
                                    Fail
                                  </Button>
                                </div>
                              )}
                              
                              {/* Join buttons for ongoing meetings */}
                              {(interview.isStarted || interview.status === "in-progress" || interview.status === "upcoming") && 
                              !["completed", "succeeded", "failed"].includes(interview.status) && (
                                <div className="flex gap-2 w-full">
                                  <Button 
                                    className="flex-1" 
                                    onClick={() => handleStartMeeting(interview)}
                                    variant={isStartedEarly && isCandidate ? "destructive" : "default"}
                                    size={isStartedEarly && isCandidate ? "lg" : "default"}
                                  >
                                    <PlayIcon className="h-4 w-4 mr-2" />
                                    {isStartedEarly && isCandidate ? "JOIN NOW!" : (interview.isStarted ? "Join Meeting" : "Start Meeting")}
                                  </Button>
                                  
                                  <Button
                                    variant="outline"
                                    onClick={() => window.open(meetingLink, "_blank")}
                                  >
                                    <LinkIcon className="h-4 w-4 mr-2" />
                                    Open Link
                                  </Button>
                                </div>
                              )}
                              
                              {isInterviewer && (
                                <CommentDialog interviewId={interview._id}>
                                  <Button 
                                    variant="outline" 
                                    className="w-full"
                                  >
                                    <MessageSquareIcon className="h-4 w-4 mr-2" />
                                    Add Comment
                                  </Button>
                                </CommentDialog>
                              )}
                            </CardFooter>
                          </Card>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )
          )}
          {/* If no interviews text */}
          {interviews.length === 0 && (
             <div className="text-center py-12 text-muted-foreground">No interviews scheduled</div>
          )}
        </div>
      )}
    </div>
  );
}
export default InterviewScheduleUI;