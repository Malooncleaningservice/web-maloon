export type JobStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export type Photo = {
  id: string;
  url?: string; // stamped image as a data URL; only sent when a single job is loaded
  takenByName?: string | null;
  photoTakenAt?: string | null;
  takenAt?: string;
  comment?: string | null;
};

export type Task = {
  id: string;
  description: string;
  completed: boolean;
  requiredPhoto: boolean;
  completedBy: string | null; // worker id
  completedAt: string | null;
  photos: Photo[];
};

export type PrepTask = Pick<Task, 'id' | 'description' | 'completed' | 'completedBy' | 'completedAt'>;

export type Section = { id: string; name: string; tasks: Task[] };

export type Job = {
  id: string;
  clientName: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  status: JobStatus;
  scheduledDate: string | null;
  completedAt: string | null;
  notes: string | null;
  sections: Section[];
  startWithTasks: PrepTask[];
  assignments: { workerId: string; worker: { id: string; firstName: string; lastName: string } }[];
};

export type User = {
  id: string;
  role: string;
  workerId: string | null;
  mustResetPassword: boolean;
  worker: { id: string; firstName: string; lastName: string } | null;
};

export type WorkerProfile = {
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
};

export type ProfileChange = {
  id: string;
  field: string;
  newValue: string;
  status: 'pending' | 'approved' | 'rejected';
};
