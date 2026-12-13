import { createPortfolioClient } from "@youngwon/portfolio-sdk";

/** @param {Parameters<typeof createPortfolioClient>[0]} options */
export async function listProjects(options) {
  const client = createPortfolioClient(options);
  const { data, response } = await client.GET("/api/v1/projects");

  if (response.status !== 200) {
    throw new Error(`Portfolio project list returned HTTP ${response.status}`);
  }
  if (!Array.isArray(data)) {
    throw new Error("Portfolio project list response must be an array");
  }

  return data;
}
