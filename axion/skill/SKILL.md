---
name: openfilm
description: Use for requests to trim or edit video, add captions, continue a video project, or export a finished clip. Create an editable project from the user's media when they want to keep editing.
---

# Video editing

Use the media, edit range, and deliverables the user requested. For a follow-up edit, resolve the existing project from its card or the previous operation's receipt and edit that project.

Write for the person who asked for the edit. Reply in their language with one or two plain sentences about the result, the edited range or duration, and the card that opens the project or requested export. If blocked, explain what worked and what input is needed in everyday language. Include commands, API details, internal identifiers, and device paths only when the user asks for technical diagnostics. Keep credentials out of replies, cards, and tool output.

## Editing and delivery

- Use the approved OpenFilm Studio for the current workspace and the CLI from the same installation. Verify that the client is connected to the managed instance before editing. Use its supported agent access and log only status, project identity, and edit results. Studio stores projects, exports, and preferences in the Skill data directory.
- Read the project ID from the save receipt. When the user wants to keep editing, use `present` to deliver `userservice://openfilm/studio/#/projects/<project-id>`. Give the card the project name or a short title such as “Open editing project,” in the user's language.
- Verify the source media, saved edit, and project ID. A project requested for continued editing in chat is complete when the project exists in the managed Studio and its project card is delivered. Export a video when the user requests one and deliver it as a file card.
