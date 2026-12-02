import { GitHubIssueCreator } from "@aviation/shared-sdk";
import { config } from "./config.js";

export const githubIssueCreator = new GitHubIssueCreator({
  serviceId: "aviation-accident-tracker",
  requireDebug: true,
  debug: config.env === "development",
});
