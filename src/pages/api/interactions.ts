// pages/api/interactions.ts
import { verifyKey } from "discord-interactions";
import getRawBody from "raw-body";
import type { NextApiRequest, NextApiResponse } from "next";

export const config = { api: { bodyParser: false } };

const CLICKUP_BASE = "https://api.clickup.com/api/v2";
const FOLDER_ID = process.env.CLICKUP_FOLDER_ID!;
const TEAM_ID = process.env.CLICKUP_TEAM_ID!;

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

  return sortedLists[0].id;
}

// Function to get member info by ID
async function getMemberById(memberId: string) {
  try {
    // Get the most recent list first
    const listId = await getMostRecentList();

    // Get members from the list
    const res = await fetch(`${CLICKUP_BASE}/list/${listId}/member`, {
      method: "GET",
      headers: {
        Authorization: process.env.CLICKUP_TOKEN!,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();

    if (data.members && data.members.length > 0) {
      const member = data.members.find(
        (m: any) => m.id.toString() === memberId
      );
      return member ? member.username : null;
    }

    return null;
  } catch (error) {
    console.error("Error fetching member by ID:", error);
    return null;
  }
}

// Extract task ID from URL or return as-is if already an ID
function extractTaskIdFromInput(input: string): string {
  // Check if it's a ClickUp URL
  // Formats: https://app.clickup.com/t/abc123 or https://app.clickup.com/t/12345678/abc123 or https://app.clickup.com/t/12345678/DEV-123
  const urlMatch = input.match(/clickup\.com\/t\/(?:\d+\/)?([a-zA-Z0-9-]+)/);
  if (urlMatch) {
    return urlMatch[1];
  }
  // Otherwise, assume it's already a task ID (trim any whitespace)
  return input.trim();
}

// Check if the ID looks like a custom task ID (e.g., DEV-12063, PROJ-123)
function isCustomTaskId(taskId: string): boolean {
  // Custom task IDs typically have a prefix with letters followed by a hyphen and numbers
  return /^[A-Z]+-\d+$/i.test(taskId);
}

// Resolve a task ID (custom or internal) to the internal task ID
async function resolveTaskId(input: string): Promise<string> {
  const taskId = extractTaskIdFromInput(input);
  
  // If it doesn't look like a custom ID, return as-is
  if (!isCustomTaskId(taskId)) {
    return taskId;
  }
  
  // It's a custom ID, we need to fetch the task to get the internal ID
  console.log(`Resolving custom task ID: ${taskId}`);
  
  try {
    const res = await fetch(
      `${CLICKUP_BASE}/task/${taskId}?custom_task_ids=true&team_id=${TEAM_ID}`,
      {
        method: "GET",
        headers: {
          Authorization: process.env.CLICKUP_TOKEN!,
          "Content-Type": "application/json",
        },
      }
    );

    if (!res.ok) {
      console.error(`Failed to resolve custom task ID ${taskId}: ${res.status}`);
      // Return original ID and let ClickUp handle the error
      return taskId;
    }

    const task = await res.json();
    console.log(`Resolved ${taskId} to internal ID: ${task.id}`);
    return task.id;
  } catch (error) {
    console.error(`Error resolving custom task ID ${taskId}:`, error);
    return taskId;
  }
}

async function createClickUpTask(
  listId: string,
  {
    name,
    description,
    tag,
    priority,
    assigneeId,
    createdBy,
    parent,
  }: {
    name: string;
    description: string;
    tag: string;
    priority: number;
    assigneeId?: string;
    createdBy?: string;
    parent?: string;
  }
) {
  // Build task description with created by info
  let taskDescription = `**Tag:** ${tag}\n**Priority:** ${priority}\n`;
  if (createdBy) {
    taskDescription += `**Created by:** ${createdBy}\n`;
  }
  taskDescription += `\n${description}`;

  // Build request body
  const taskData: any = {
    name,
    description: taskDescription,
    tags: [tag],
    priority,
  };

  // Add assignees if specified and not "unassigned"
  if (assigneeId && assigneeId !== "unassigned") {
    taskData.assignees = [parseInt(assigneeId)];
  }

  // Add parent task if specified
  if (parent) {
    taskData.parent = parent;
  }

  const res = await fetch(`${CLICKUP_BASE}/list/${listId}/task`, {
    method: "POST",
    headers: {
      Authorization: process.env.CLICKUP_TOKEN!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(taskData),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`ClickUp API error (${res.status}): ${errorText}`);
  }

  return res.json();
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const sig = req.headers["x-signature-ed25519"] as string;
  const ts = req.headers["x-signature-timestamp"] as string;

  // Check for required headers
  if (!sig || !ts) {
    return res.status(400).json({ error: "Missing required Discord headers" });
  }

  const raw = (await getRawBody(req)).toString();

  // 1) Verify Discord signature
  try {
    const isValid = await verifyKey(
      raw,
      sig,
      ts,
      process.env.DISCORD_PUBLIC_KEY!
    );
    if (!isValid) {
      return res.status(401).send("Invalid request signature");
    }
  } catch (error) {
    console.error("Signature verification error:", error);
    return res.status(401).send("Signature verification failed");
  }
  // Handle GET requests for health checks
  if (req.method === "GET") {
    return res
      .status(200)
      .json({ message: "Discord interactions endpoint is live" });
  }

  // Only accept POST requests for interactions
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const payload = JSON.parse(raw);

  // 2) Discord PING
  if (payload.type === 1) {
    return res.json({ type: 1 });
  }

  // 3) Slash command
  if (payload.type === 2 && payload.data.name === "ticket") {
    const opts = (payload.data.options as any[]).reduce((acc, o) => {
      acc[o.name] = o.value;
      return acc;
    }, {} as Record<string, string>);

    const title = opts.title!;
    const tag = opts.tag || "back-end";
    const priorityStr = opts.priority || "Normal";
    const desc = opts.description!;
    const assigneeId = opts.assignee; // Optional assignee
    const selectedListId = opts.list; // Optional list selection
    const createdById = opts.created_by; // Optional created by selection
    const parentInput = opts.parent; // Optional parent task ID or URL
    const priorityMap = { Low: 4, Normal: 3, High: 2, Urgent: 1 };
    const priorityNum =
      priorityMap[priorityStr as keyof typeof priorityMap] ?? 3;

    // Extract Discord user info for fallback "created by"
    const discordUser = payload.member?.user || payload.user;
    const discordUserInfo = discordUser
      ? `${discordUser.username}${
          discordUser.discriminator !== "0"
            ? `#${discordUser.discriminator}`
            : ""
        } (Discord ID: ${discordUser.id})`
      : "Unknown Discord User";

    try {
      // Determine created by information
      let createdBy: string | undefined;

      if (createdById && createdById !== "unassigned") {
        // Look up the selected team member
        const memberName = await getMemberById(createdById);
        if (memberName) {
          createdBy = `${memberName} (ClickUp Member)`;
        } else {
          createdBy = `User ID: ${createdById} (ClickUp Member)`;
        }
      } else if (!createdById) {
        // Default behavior: use Discord user info
        createdBy = discordUserInfo;
      }
      // If createdById is "unassigned", createdBy remains undefined

      // Use selected list or get the most recent list as fallback
      let listId: string;
      if (selectedListId && selectedListId !== "default") {
        listId = selectedListId;
        console.log("Using selected list:", listId);
      } else {
        listId = await getMostRecentList();
        console.log("Using most recent list (fallback):", listId);
      }

      // Resolve parent task ID if provided (handles custom IDs like DEV-123)
      const parentTaskId = parentInput ? await resolveTaskId(parentInput) : undefined;
      if (parentTaskId) {
        console.log("Using parent task:", parentTaskId);
      }

      const task = await createClickUpTask(listId, {
        name: title,
        description: desc,
        tag,
        priority: priorityNum,
        assigneeId,
        createdBy,
        parent: parentTaskId,
      });

      // 4) Respond to Discord
      let responseContent = `✅ Ticket created: ${task.url}`;
      if (assigneeId && assigneeId !== "unassigned") {
        responseContent += `\n👤 Assigned to user ID: ${assigneeId}`;
      }
      if (selectedListId && selectedListId !== "default") {
        responseContent += `\n📋 Created in selected list: ${selectedListId}`;
      } else {
        responseContent += `\n📋 Created in default list (most recent)`;
      }
      if (parentTaskId) {
        responseContent += `\n🔗 Subtask of: ${parentTaskId}`;
      }
      //  Add playful line saying 3mor at your service
      responseContent += `\n😏 3mor at your service`;

      return res.json({
        type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
        data: {
          content: responseContent,
        },
      });
    } catch (err: any) {
      console.error(err);
      return res.json({
        type: 4,
        data: { content: `❌ Failed to create ticket: ${err.message}` },
      });
    }
  }

  // 5) Fallback
  res.status(200).end();
}
