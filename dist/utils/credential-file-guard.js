import fs from "node:fs";
import path from "node:path";
const CREDENTIAL_FILE_NAMES = [
    /^\.env(?!\.(example|sample|template|dist)$)(\..+)?$/i,
    /^\.(npmrc|netrc|pgpass|git-credentials)$/i,
    /\.(p12|pfx|jks|keystore|kdbx|ppk)$/i,
];
const CREDENTIAL_FOLDERS = new Set([".ssh", ".aws", ".gnupg", ".kube"]);
/** Enough to find the header of a key file or of a service account JSON. */
const HEADER_BYTES = 4096;
function containsPrivateKey(filePath) {
    const file = fs.openSync(filePath, "r");
    try {
        const buffer = Buffer.alloc(HEADER_BYTES);
        const length = fs.readSync(file, buffer, 0, HEADER_BYTES, 0);
        return /-----BEGIN [A-Z ]*PRIVATE KEY/.test(buffer.toString("latin1", 0, length));
    }
    finally {
        fs.closeSync(file);
    }
}
/**
 * Recognizes files that hold credentials. Issue texts can come from outside the team and may try to
 * talk the model into attaching local secrets, and an upload is visible to everyone in the project.
 */
export function looksLikeCredentialFile(filePath) {
    // Follow links, so that a harmless name cannot point to a credential file
    return [path.resolve(filePath), fs.realpathSync(filePath)].some((candidate) => {
        const segments = candidate.split(/[\\/]/);
        const name = segments.pop() ?? "";
        return (CREDENTIAL_FILE_NAMES.some((pattern) => pattern.test(name)) ||
            segments.some((segment) => CREDENTIAL_FOLDERS.has(segment.toLowerCase())));
    }) || containsPrivateKey(filePath);
}
//# sourceMappingURL=credential-file-guard.js.map