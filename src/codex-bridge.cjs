'use strict';
// This adapter only forwards lifecycle metadata and reply summaries. It never
// returns approval decisions or reads Codex credentials/transcripts.
process.argv.push('--codex');
require('./bridge.cjs');
