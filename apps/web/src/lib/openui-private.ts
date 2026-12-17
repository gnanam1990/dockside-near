/*
 * Import this before @openuidev/react-lang. In development react-lang auto-mounts the OpenUI
 * devtools widget (a dynamic import plus a floating panel). Dockside does not want that next to a
 * trade, so this sets the shared flag the bootstrap checks and the widget never loads. Production
 * builds drop the bootstrap entirely.
 */
const AUTO_MOUNT_FLAG = Symbol.for("openui.devtools.autoMount");
(globalThis as Record<symbol, unknown>)[AUTO_MOUNT_FLAG] = true;

export {};
