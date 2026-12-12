// SPDX-License-Identifier: GPL-3.0-or-later
const { normalizePublicHostname } = require("./real-site-report");

if (process.env.CONTACT_PUBLIC_SITE !== "true") throw new Error("explicit operator intent is required");
normalizePublicHostname(process.env.PUBLIC_HOSTNAME);
process.stdout.write("Explicit one-host public-site observation intent validated.\n");
