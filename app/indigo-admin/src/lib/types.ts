export type JobStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export type User = {
  id: string;
  email: string | null;
  role: string;
  workerId: string | null;
  displayName: string | null;
  mustResetPassword: boolean;
};

export type Name = { id: string; firstName: string; lastName: string };
export type Assignment = { id: string; workerId: string; worker: Name };

export type JobSummary = {
  id: string;
  clientName: string;
  address: string;
  status: JobStatus;
  scheduledDate: string | null;
  completedAt: string | null;
  assignments: Assignment[];
};

/** Today's list also says how far along each job is. */
export type TodayJob = JobSummary & { sections: { tasks: { completed: boolean }[] }[] };

export type Today = { todayJobs: TodayJob[]; upcomingJobs: TodayJob[] };

export type Photo = { id: string; url: string; takenByName: string | null; comment: string | null };

export type PrepTask = {
  id: string;
  description: string;
  completed: boolean;
  completedBy: string | null; // worker id
  completedAt: string | null;
};

export type Task = PrepTask & { requiredPhoto: boolean; photos: Photo[] };

export type Section = { id: string; name: string; tasks: Task[] };

export type Job = JobSummary & {
  clientPhone: string | null;
  client: { phone: string | null } | null;
  notes: string | null;
  sections: Section[];
  startWithTasks: PrepTask[];
};

export type DayAssignment = { id: string; jobId: string; clientName: string; status: JobStatus; scheduledDate: string | null };

/** Times are wall-clock text such as "08:00"; dayOfWeek 0 is Sunday. */
export type Availability = { dayOfWeek: number; startTime: string; endTime: string };

export type DayWorker = Name & { assignments: DayAssignment[]; availability: Availability[] };

export type Dispatch = {
  date: string;
  jobs: JobSummary[];
  workers: DayWorker[];
  days?: { date: string; jobs: JobSummary[] }[];
};

export type Quote = {
  id: string;
  clientName: string | null;
  squareFootage: number;
  total: number;
  status: QuoteStatus;
  quoteLineItems: { name: string }[];
  job: { id: string } | null;
};

export type Worker = Name & { phone: string | null; status: string; w9Reviewed: boolean };

export type ProfileChange = {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null; // the server leaves this out for W-9 details
  worker: Name;
};
