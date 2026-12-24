import type {
  BacklogComment,
  BacklogIssue,
  BacklogNotification,
  BacklogProject,
  BacklogPullRequest,
  BacklogUser,
  BacklogWiki,
} from "../../src/types.js";

/** Minimal API objects with the fields the tools read. Pass overrides for the case under test. */

export const user = (overrides: Partial<BacklogUser> = {}): BacklogUser => ({
  id: 1,
  userId: "admin",
  name: "Admin",
  roleType: 1,
  lang: "ja",
  mailAddress: "admin@example.invalid",
  lastLoginTime: "2026-12-01T00:00:00Z",
  ...overrides,
});

export const project = (overrides: Partial<BacklogProject> = {}): BacklogProject => ({
  id: 4242,
  projectKey: "DEMO",
  name: "Demo project",
  chartEnabled: true,
  subtaskingEnabled: true,
  projectLeaderCanEditProjectLeader: false,
  useWikiTreeView: true,
  textFormattingRule: "markdown",
  archived: false,
  displayOrder: 0,
  useDevAttributes: true,
  ...overrides,
});

export const status = (id: number, name: string) => ({ id, projectId: 4242, name, color: "#ed8077", displayOrder: id });

export const issue = (overrides: Partial<BacklogIssue> = {}): BacklogIssue => ({
  id: 100,
  projectId: 4242,
  issueKey: "DEMO-1",
  keyId: 1,
  issueType: { id: 2, projectId: 4242, name: "Task", color: "#7ea800", displayOrder: 0, templateSummary: null, templateDescription: null },
  summary: "First issue",
  description: "",
  resolution: null,
  priority: { id: 3, name: "Normal" },
  status: status(1, "Open"),
  assignee: null,
  category: [],
  versions: [],
  milestone: [],
  startDate: null,
  dueDate: null,
  estimatedHours: null,
  actualHours: null,
  parentIssueId: null,
  createdUser: user(),
  created: "2026-12-01T03:00:00Z",
  updatedUser: user(),
  updated: "2026-12-02T03:00:00Z",
  customFields: [],
  attachments: [],
  sharedFiles: [],
  stars: [],
  ...overrides,
});

export const comment = (overrides: Partial<BacklogComment> = {}): BacklogComment => ({
  id: 6586,
  content: "Looks good",
  changeLog: null,
  createdUser: user(),
  created: "2026-12-02T03:00:00Z",
  updated: "2026-12-02T03:00:00Z",
  stars: [],
  notifications: [],
  ...overrides,
});

export const wiki = (overrides: Partial<BacklogWiki> = {}): BacklogWiki => ({
  id: 3,
  projectId: 4242,
  name: "Home",
  content: "Welcome",
  tags: [],
  attachments: [],
  sharedFiles: [],
  stars: [],
  createdUser: user(),
  created: "2026-12-01T03:00:00Z",
  updatedUser: user(),
  updated: "2026-12-02T03:00:00Z",
  ...overrides,
});

export const pullRequest = (overrides: Partial<BacklogPullRequest> = {}): BacklogPullRequest => ({
  id: 7,
  projectId: 4242,
  repositoryId: 5,
  number: 12,
  summary: "Fix login",
  description: "Details",
  base: "main",
  branch: "fix/login",
  status: { id: 1, name: "Open" },
  assignee: null,
  issue: null,
  baseCommit: null,
  branchCommit: null,
  closeAt: null,
  mergeAt: null,
  createdUser: user(),
  created: "2026-12-01T03:00:00Z",
  updatedUser: user(),
  updated: "2026-12-02T03:00:00Z",
  ...overrides,
});

export const notification = (overrides: Partial<BacklogNotification> = {}): BacklogNotification => ({
  id: 299,
  alreadyRead: true,
  resourceAlreadyRead: false,
  reason: 2,
  sender: user({ name: "Sender" }),
  project: project(),
  issue: issue(),
  comment: comment(),
  pullRequest: null,
  pullRequestComment: null,
  created: "2026-12-02T03:00:00Z",
  ...overrides,
});

const repository = {
  id: 5, projectId: 4242, name: "app", description: null, hookUrl: null,
  httpUrl: "https://example.invalid/git/DEMO/app.git", sshUrl: "demo@example.invalid:/DEMO/app.git",
  displayOrder: 0, pushedAt: null, createdUser: user(), created: "2026-12-01T03:00:00Z", updatedUser: user(), updated: "2026-12-02T03:00:00Z",
};

const space = {
  spaceKey: "demo", name: "Demo space", ownerId: 1, lang: "ja", timezone: "Asia/Tokyo", reportSendTime: "08:00:00",
  textFormattingRule: "markdown", created: "2026-01-01T00:00:00Z", updated: "2026-01-01T00:00:00Z",
};

const activity = { id: 50, project: project(), type: 1, content: { id: 1, key_id: 1, summary: "First issue" }, notifications: [], createdUser: user(), created: "2026-12-02T03:00:00Z" };

export const attachment = { id: 9, name: "screen.png", size: 2048, createdUser: user(), created: "2026-12-02T03:00:00Z" };

const PR = "/projects/[^/]+/git/repositories/[^/]+/pullRequests";

/** Default answer per endpoint, first match wins. */
export const defaultReplies: Array<[method: string, path: RegExp, body: unknown]> = [
  ["GET", /^\/space$/, space],
  ["POST", /^\/space\/attachment$/, { id: 9, name: "screen.png", size: 2048 }],
  ["GET", /^\/users\/(myself|\d+)$/, user()],
  ["GET", /^\/users\/\d+\/activities$/, [activity]],
  ["GET", /^(\/projects\/[^/]+)?\/users$/, [user()]],
  ["GET", /^\/projects$/, [project()]],
  ["GET", /^\/projects\/[^/]+$/, project()],
  ["GET", /^\/projects\/[^/]+\/statuses$/, [status(1, "Open"), status(4, "Closed")]],
  ["GET", /^\/priorities$/, [{ id: 3, name: "Normal" }]],
  ["GET", /^\/resolutions$/, [{ id: 0, name: "Fixed" }]],
  ["GET", /^\/projects\/[^/]+\/issueTypes$/, [issue().issueType]],
  ["GET", /^\/projects\/[^/]+\/categories$/, [{ id: 8, name: "Backend", displayOrder: 0 }]],
  ["GET", /^\/projects\/[^/]+\/versions$/, [{ id: 30, projectId: 4242, name: "v1", description: null, startDate: null, releaseDueDate: null, archived: false, displayOrder: 0 }]],
  ["GET", /^\/projects\/[^/]+\/customFields$/, [{ id: 11, typeId: 6, name: "OS", description: "", required: false, applicableIssueTypes: [], allowAddItem: false, items: [{ id: 1, name: "iOS", displayOrder: 0 }] }]],
  ["GET", /^\/projects\/[^/]+\/activities$/, [activity]],
  ["GET", /^\/projects\/[^/]+\/git\/repositories$/, [repository]],
  ["GET", /^\/projects\/[^/]+\/git\/repositories\/[^/]+$/, repository],
  ["GET", new RegExp(`^${PR}$`), [pullRequest()]],
  ["POST", new RegExp(`^${PR}$`), pullRequest()],
  ["GET", new RegExp(`^${PR}/\\d+$`), pullRequest()],
  ["PATCH", new RegExp(`^${PR}/\\d+$`), pullRequest()],
  ["GET", new RegExp(`^${PR}/\\d+/comments$`), [comment()]],
  ["POST", new RegExp(`^${PR}/\\d+/comments$`), comment()],
  ["GET", /^\/issues$/, [issue()]],
  ["GET", /^\/issues\/count$/, { count: 3 }],
  ["POST", /^\/issues$/, issue()],
  ["GET", /^\/issues\/[^/]+\/comments$/, [comment()]],
  ["GET", /^\/issues\/[^/]+\/attachments$/, [attachment]],
  ["GET", /^\/issues\/[^/]+$/, issue()],
  ["PATCH", /^\/issues\/[^/]+$/, issue()],
  ["DELETE", /^\/issues\/[^/]+$/, issue()],
  ["POST", /^\/issues\/[^/]+\/comments$/, comment()],
  ["PATCH", /^\/issues\/[^/]+\/comments\/\d+$/, comment()],
  ["DELETE", /^\/issues\/[^/]+\/comments\/\d+$/, comment()],
  ["GET", /^\/wikis$/, [wiki()]],
  ["POST", /^\/wikis$/, wiki()],
  ["GET", /^\/wikis\/\d+$/, wiki()],
  ["PATCH", /^\/wikis\/\d+$/, wiki()],
  ["GET", /^\/notifications$/, [notification()]],
  ["GET", /^\/notifications\/count$/, { count: 5 }],
  ["POST", /^\/notifications\/(\d+\/)?markAsRead$/, {}],
];
