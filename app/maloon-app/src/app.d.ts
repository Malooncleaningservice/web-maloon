declare global {
	namespace App {
		interface Locals {
			lang: 'en' | 'es';
			user: {
				id: string;
				email: string | null;
				role: string;
				workerId: string | null;
				mustResetPassword: boolean;
				displayName: string | null;
				worker?: {
					id: string;
					firstName: string;
					lastName: string;
				} | null;
			} | null;
			sessionToken: string | null;
			sessionId?: string;
		}
		interface PageData {
			user: Locals['user'];
			lang: Locals['lang'];
			flash?: { type: 'success' | 'error'; message: string };
		}
	}
}

export {};