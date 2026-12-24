import type { BacklogUser } from "../types.js";
import { apiGet } from "./backlog-client.js";

let currentUser: Promise<BacklogUser> | undefined;

/** The owner of the API key. Kept after the first call, because a key never changes its owner. */
export function getCurrentUser(): Promise<BacklogUser> {
  currentUser ??= apiGet<BacklogUser>("/users/myself").catch((error: unknown) => {
    // Do not keep a failure, or one network problem would break every later call
    currentUser = undefined;
    throw error;
  });
  return currentUser;
}
