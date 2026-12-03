import { useState } from "react";
import { Alert, Image, Pressable, Text, View } from "react-native";

import { storyApi } from "../../api/storyApi";
import type { ChatMessage } from "../../storage";
import { fonts, palette } from "../../theme";

/**
 * A story someone mentioned you in, the way Instagram shows it: the story itself
 * and "Add to your story". Adding it puts a copy on your story and tells them.
 */
export function StoryMentionCard({ message, accessToken, mine }: { message: ChatMessage; accessToken?: string; mine: boolean }) {
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");
  const mention = message.storyMention;
  const canAdd = !mine && message.type === "story_mention" && !!accessToken && !!mention && state !== "added";

  const add = async () => {
    if (!accessToken || !mention || state === "adding") return;
    setState("adding");
    try {
      await storyApi.addMentionedStory(accessToken, mention.storyId);
      setState("added");
    } catch (e: unknown) {
      setState("idle");
      Alert.alert("Story", e instanceof Error ? e.message : "Could not add it to your story.");
    }
  };

  return (
    <View style={{ width: 230, borderRadius: 18, overflow: "hidden", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EDE6F0" }}>
      {!!mention?.mediaUrl && <Image source={{ uri: mention.mediaUrl }} style={{ width: "100%", height: 300 }} resizeMode="cover" />}
      <View style={{ padding: 12, gap: 10 }}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>{message.text}</Text>
        {canAdd && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to your story"
            onPress={() => void add()}
            disabled={state === "adding"}
            style={{ minHeight: 42, borderRadius: 21, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center", opacity: state === "adding" ? 0.6 : 1 }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: "#FFFFFF" }}>{state === "adding" ? "Adding..." : "Add to your story"}</Text>
          </Pressable>
        )}
        {state === "added" && <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>Added to your story</Text>}
      </View>
    </View>
  );
}
