import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { storyApi, type StoryResponses, type StorySticker } from "../../api/storyApi";
import { fonts, palette, radius } from "../../theme";
import { Avatar, Sheet } from "../posts/PostSheets";
import { timeAgo } from "../posts/postFormat";
import { newestFirst, orderViewers } from "./storyOrder";

/** Typing an answer to someone's question sticker. */
export function AnswerSheet({
  target,
  accessToken,
  onClose,
}: {
  target: { storyId: string; stickerId: string; prompt: string } | null;
  accessToken: string;
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    if (target) {
      setBody("");
      setState("idle");
      setError("");
    }
  }, [target]);

  const send = async () => {
    if (!target || !body.trim() || state === "sending") return;
    setState("sending");
    setError("");
    try {
      await storyApi.answer(accessToken, target.storyId, target.stickerId, body.trim());
      setState("sent");
      setTimeout(onClose, 900);
    } catch (e: any) {
      setError(e?.message || "Could not send your answer.");
      setState("idle");
    }
  };

  return (
    <Sheet visible={!!target} title={target?.prompt || "Answer"} onClose={onClose}>
      {state === "sent" ? (
        <View style={{ alignItems: "center", padding: 28, gap: 8 }}>
          <Ionicons name="checkmark-circle" size={44} color={palette.emerald} />
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.ink }}>Sent</Text>
        </View>
      ) : (
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput
            autoFocus
            multiline
            value={body}
            onChangeText={setBody}
            maxLength={300}
            placeholder="Type your answer..."
            placeholderTextColor={palette.slate}
            accessibilityLabel="Your answer"
            style={{
              minHeight: 90,
              borderRadius: 14,
              backgroundColor: palette.paperSand,
              padding: 12,
              fontFamily: fonts.body,
              fontSize: 15,
              color: palette.ink,
              textAlignVertical: "top",
              ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
            }}
          />
          {!!error && <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.crimson }}>{error}</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send answer"
            onPress={() => void send()}
            disabled={!body.trim() || state === "sending"}
            style={{ minHeight: 46, borderRadius: radius.pill, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center", opacity: body.trim() ? 1 : 0.5 }}
          >
            {state === "sending" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>Send</Text>}
          </Pressable>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, textAlign: "center" }}>Only they can see your answer.</Text>
        </View>
      )}
    </Sheet>
  );
}

type Person = StoryResponses["views"][number]["user"];

/** A section heading, like Instagram's: a bold title with the count beside it. */
function SectionHeader({ title, count }: { title: string; count: number }) {
  return (
    <Text accessibilityRole="header" style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: palette.ink, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
      {title} <Text style={{ fontFamily: fonts.body, color: palette.slate }}>{count}</Text>
    </Text>
  );
}

/** Nothing in a section yet: one grey line. */
function Empty({ text }: { text: string }) {
  return <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, paddingHorizontal: 16, paddingVertical: 8 }}>{text}</Text>;
}

/** A person, like a row in Instagram's viewers list: picture, name, time, and a red heart if they liked. */
function PersonRow({ user, sub, liked = false }: { user: Person; sub: string; liked?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Avatar person={user} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>
          {user.username}
        </Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, marginTop: 1 }}>{sub}</Text>
      </View>
      {liked && <Ionicons name="heart" size={20} color="#FF3B5C" />}
    </View>
  );
}

/** Your story's activity: who saw it, who liked it, the poll votes and the answers. Only you see this. */
export function ResponsesSheet({
  storyId,
  stickers,
  accessToken,
  onClose,
}: {
  storyId: string | null;
  stickers: StorySticker[];
  accessToken: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<StoryResponses | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!storyId) return;
    setData(null);
    setError("");
    storyApi
      .responses(accessToken, storyId)
      .then(setData)
      .catch((e) => setError(e?.message || "Could not load responses."));
  }, [storyId, accessToken]);

  const polls = stickers.filter((s) => s.kind === "poll") as Extract<StorySticker, { kind: "poll" }>[];
  const hasQuestion = stickers.some((s) => s.kind === "question");

  return (
    <Sheet visible={!!storyId} title="Story activity" tall onClose={onClose}>
      {!data ? (
        error ? (
          <Text style={{ fontFamily: fonts.body, fontSize: 14, color: palette.crimson, textAlign: "center", padding: 24 }}>{error}</Text>
        ) : (
          <ActivityIndicator color={palette.crimson} style={{ marginTop: 30 }} />
        )
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <SectionHeader title="Seen by" count={data.views.length} />
          {data.views.length === 0 ? (
            <Empty text="Nobody has seen it yet." />
          ) : (
            orderViewers(data.views).map((v) => <PersonRow key={`view-${v.user.userId}`} user={v.user} sub={timeAgo(v.at)} liked={v.liked} />)
          )}

          <SectionHeader title="Likes" count={data.likes.length} />
          {data.likes.length === 0 ? (
            <Empty text="No likes yet." />
          ) : (
            newestFirst(data.likes).map((l) => <PersonRow key={`like-${l.user.userId}`} user={l.user} sub={timeAgo(l.at)} liked />)
          )}

          {polls.map((poll) => {
            const votes = data.votes.filter((v) => v.stickerId === poll.id);
            return (
              <View key={poll.id}>
                <SectionHeader title={poll.question || "Poll"} count={votes.length} />
                {poll.options.map((option, index) => {
                  const these = votes.filter((v) => v.choice === index);
                  const pct = votes.length ? Math.round((these.length / votes.length) * 100) : 0;
                  return (
                    <View key={index} style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 6 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                        <Text style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>{option}</Text>
                        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>
                          {these.length} · {pct}%
                        </Text>
                      </View>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: palette.paperSand, overflow: "hidden" }}>
                        <View style={{ height: 6, width: `${pct}%`, backgroundColor: palette.crimson }} />
                      </View>
                      {these.length > 0 && (
                        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>
                          {these.map((v) => v.user.username).join(", ")}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            );
          })}

          {hasQuestion && (
            <View>
              <SectionHeader title="Answers" count={data.answers.length} />
              {data.answers.length === 0 ? (
                <Empty text="No answers yet." />
              ) : (
                data.answers.map((a) => (
                  <View key={a.id} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                    <Avatar person={a.user} size={36} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>
                        {a.user.username} <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>{timeAgo(a.at)}</Text>
                      </Text>
                      <Text style={{ fontFamily: fonts.body, fontSize: 14, color: palette.ink, marginTop: 2 }}>{a.body}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, textAlign: "center", paddingHorizontal: 16, paddingTop: 20 }}>
            Only you can see this. It goes with your story after 24 hours.
          </Text>
        </ScrollView>
      )}
    </Sheet>
  );
}
