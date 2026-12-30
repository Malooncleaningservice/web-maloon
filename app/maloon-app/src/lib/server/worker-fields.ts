// Workers' W-9 details are only sent for one worker at a time, to the page where
// the office reviews them. Every list and job uses one of these instead.

/** For a worker shown on a job. */
export const workerName = { select: { id: true, firstName: true, lastName: true } } as const;

/** For `omit`, when the rest of the worker's record is needed. */
export const w9Details = {
	w9FileUrl: true,
	w9ParsedName: true,
	w9ParsedTin: true,
	w9ParsedAddress: true,
} as const;
