import type { AuthResult, LoginInput, RegisterInput, SessionResult } from "../types/auth";

export interface AuthService {
  login(input: LoginInput): Promise<AuthResult>;
  register(input: RegisterInput): Promise<AuthResult>;
  getSession(token?: string): Promise<SessionResult>;
}
