/** Which status a job may move to next. */
export const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
	pending: ['in_progress', 'cancelled'],
	in_progress: ['completed', 'cancelled'],
	completed: [],
	cancelled: ['pending'],
};
