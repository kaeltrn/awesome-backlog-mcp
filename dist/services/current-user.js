import { apiGet } from "./backlog-client.js";
let currentUser;
/** The owner of the API key. Kept after the first call, because a key never changes its owner. */
export function getCurrentUser() {
    currentUser ??= apiGet("/users/myself").catch((error) => {
        // Do not keep a failure, or one network problem would break every later call
        currentUser = undefined;
        throw error;
    });
    return currentUser;
}
//# sourceMappingURL=current-user.js.map