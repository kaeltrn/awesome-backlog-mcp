import { toArray } from "./issue-request-body.js";
/**
 * Backlog saves a request even when it contains an ID it cannot use, and drops that value without an
 * error. These checks compare the saved data with the request, so the caller does not report it as done.
 */
function describeMissingFiles(requested, attached) {
    const expected = new Set(toArray(requested)).size;
    if (attached >= expected)
        return [];
    return [
        `attachment_id (${attached} of ${expected} files attached; upload the file again, because an uploaded file can be used only once)`,
    ];
}
function describeMissingIds(name, requested, saved) {
    const missing = (requested ?? []).filter((id) => !saved.some((item) => item.id === id));
    return missing.length > 0 ? [`${name} ${missing.join(", ")} (not found in this project)`] : [];
}
function toWarning(subject, ignored) {
    return ignored.length > 0
        ? `WARNING: ${subject} was saved, but Backlog ignored: ${ignored.join("; ")}. The rest is stored, so correct only this part.`
        : undefined;
}
export function warnAboutIgnoredIssueValues(input, saved, attachmentsBefore = 0) {
    return toWarning(saved.issueKey, [
        ...describeMissingIds("category_id", input.category_id, saved.category),
        ...describeMissingIds("version_id", input.version_id, saved.versions),
        ...describeMissingIds("milestone_id", input.milestone_id, saved.milestone),
        ...describeMissingIds("custom_fields", input.custom_fields?.map((field) => field.id), saved.customFields),
        ...describeMissingFiles(input.attachment_id, saved.attachments.length - attachmentsBefore),
    ]);
}
export function warnAboutIgnoredCommentFiles(attachmentId, saved) {
    const attached = (saved.changeLog ?? []).filter((change) => change.field === "attachment").length;
    return toWarning(`Comment #${saved.id}`, describeMissingFiles(attachmentId, attached));
}
//# sourceMappingURL=ignored-value-warning.js.map