"use server";

import { getCurrentCustomerSession } from "@/features/auth/services/request-auth";
import { requestProfileUpdate, type ProfileUpdateState } from "../services/customer-profile";

export async function updateProfile(_previous: ProfileUpdateState, form: FormData): Promise<ProfileUpdateState> {
  return requestProfileUpdate(await getCurrentCustomerSession(), form);
}
