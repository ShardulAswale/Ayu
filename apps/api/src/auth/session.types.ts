import 'express-session';

declare module 'express-session' {
  interface SessionData {
    csrfToken?: string;
    userId?: string;
    sessionVersion?: number;
    clientSignature?: string;
    clientIpSignature?: string;
    clientAgentSignature?: string;
    bindingVersion?: 3;
    authenticatedAt?: string;
    reauthenticatedAt?: string;
    absoluteExpiresAt?: string;
    riskEventAt?: Record<string, string>;
    mfaVerifiedAt?: string;
    pendingMfaUserId?: string;
    pendingMfaSessionVersion?: number;
    pendingMfaSecret?: string;
  }
}
