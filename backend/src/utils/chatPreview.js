/**
 * The text a chat notification shows. A reply is stored as
 * "↩REPLY|<parent id>|<quote>|<body>" and a game answer as
 * "🎮REPLY|<parent id>|<game>|<answer>"; the person should only see the words
 * that were typed, the way WhatsApp shows a reply.
 */
function chatPreviewText(text) {
  const value = String(text || "");
  if (value.startsWith("↩REPLY|")) {
    const [, parentId, quote, ...body] = value.split("|");
    if (parentId && quote !== undefined && body.length) return body.join("|");
  }
  if (value.startsWith("🎮REPLY|")) {
    const [, parentId, game, ...answer] = value.split("|");
    if (parentId && game !== undefined && answer.length) return `🎮 ${answer.join("|")}`;
  }
  return value;
}

module.exports = { chatPreviewText };
