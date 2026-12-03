import { Image, Pressable, Text, View } from "react-native";

import { openStoryEditorWith } from "../stories/storyStore";
import type { ChatMessage } from "../../storage";
import { fonts, palette } from "../../theme";

/**
 * A story someone mentioned you in, the way Instagram shows it: the story itself,
 * with "Add to your story". Adding opens your story editor with the photo and their
 * mention already on it; nothing is posted until you press Share there.
 */
export function StoryMentionCard({
  message,
  mine,
  partnerName,
  onOpenHome,
}: {
  message: ChatMessage;
  mine: boolean;
  /** The person in this chat: named on your side, as "You mentioned ... in your story". */
  partnerName?: string;
  /** Goes to Home, where the story editor opens. */
  onOpenHome?: () => void;
}) {
  const mention = message.storyMention;
  const added = message.type === "story_mention_added";
  const poster = message.senderId;

  const label = mine
    ? added
      ? "You added your mention to your story"
      : `You mentioned ${partnerName || "them"} in your story`
    : added
      ? message.text
      : "Mentioned you in their story";

  const canAdd = !mine && !added && !!poster && !!mention?.mediaUrl && !!mention.storyId;

  const add = () => {
    if (!canAdd || !poster || !mention) return;
    openStoryEditorWith({
      uri: mention.mediaUrl,
      width: 1080,
      height: 1920,
      mention: { storyId: mention.storyId, userId: poster, username: mention.ownerUsername.replace(/^@/, "") },
    });
    onOpenHome?.();
  };

  return (
    <View style={{ width: 230, borderRadius: 18, overflow: "hidden", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EDE6F0" }}>
      {!!mention?.mediaUrl && <Image source={{ uri: mention.mediaUrl }} style={{ width: "100%", height: 300 }} resizeMode="cover" />}
      <View style={{ padding: 12, gap: 10 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>{label}</Text>
        {canAdd && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to your story"
            onPress={add}
            style={{ minHeight: 42, borderRadius: 21, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: "#FFFFFF" }}>Add to your story</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
