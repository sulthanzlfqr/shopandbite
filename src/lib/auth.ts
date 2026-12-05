export type AuthUser = {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
};

export interface AuthProvider {
  signInWithGoogle(account?: { name: string; email: string }): Promise<AuthUser>;
  signOut(): Promise<void>;
}

function uidFromEmail(email: string) {
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (Math.imul(31, h) + email.charCodeAt(i)) | 0;
  return `cust-${Math.abs(h).toString(36)}`;
}

export const DEMO_GOOGLE_ACCOUNT = { name: "Nadia Putri", email: "nadia.demo@example.com", uid: "cust-demo" };

export const mockGoogleAuth: AuthProvider = {
  async signInWithGoogle(account) {
    await new Promise((r) => setTimeout(r, 450));
    const picked = account ?? DEMO_GOOGLE_ACCOUNT;
    const email = picked.email.trim().toLowerCase();
    return {
      uid: email === DEMO_GOOGLE_ACCOUNT.email ? DEMO_GOOGLE_ACCOUNT.uid : uidFromEmail(email),
      displayName: picked.name.trim(),
      email,
      photoURL: "",
    };
  },
  async signOut() {},
};

export const authProvider: AuthProvider = mockGoogleAuth;
