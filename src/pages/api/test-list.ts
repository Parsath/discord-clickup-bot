// pages/api/test-list.ts
// Test endpoint to see the list returned by getMostRecentList
import type { NextApiRequest, NextApiResponse } from "next";

const CLICKUP_BASE = "https://api.clickup.com/api/v2";
const FOLDER_ID = process.env.CLICKUP_FOLDER_ID!;

async function getMostRecentList() {
  const res = await fetch(`${CLICKUP_BASE}/folder/${FOLDER_ID}/list`, {
    method: "GET",
    headers: {
      Authorization: process.env.CLICKUP_TOKEN!,
      "Content-Type": "application/json",
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch lists from folder (${res.status})`);
  }

  const data = await res.json();
  const lists = data.lists;

  if (!lists || lists.length === 0) {
    throw new Error("No lists found in the folder");
  }

  // Sort lists by start_date (most recent first)
  const sortedLists = lists.sort(
    (a: any, b: any) => parseInt(b.start_date) - parseInt(a.start_date)
  );

  return {
    selectedList: sortedLists[0],
    allLists: sortedLists,
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const result = await getMostRecentList();

    return res.status(200).json({
      success: true,
      message: "Most recent list retrieved successfully",
      selectedListId: result.selectedList.id,
      selectedListName: result.selectedList.name,
      selectedListStartDate: result.selectedList.start_date
        ? new Date(parseInt(result.selectedList.start_date)).toISOString()
        : null,
      totalListsInFolder: result.allLists.length,
      allLists: result.allLists.map((list: any) => ({
        id: list.id,
        name: list.name,
        start_date: list.start_date
          ? new Date(parseInt(list.start_date)).toISOString()
          : null,
        start_date_raw: list.start_date,
      })),
    });
  } catch (err: any) {
    console.error("Error in test-list endpoint:", err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
