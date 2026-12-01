import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import { storyApi, type StoryResponses, type StorySticker } from "../../api/storyApi";
import { fonts, palette, radius } from "../../theme";
import { Avatar, Sheet } from "../posts/PostSheets";
import { timeAgo } from "../posts/postFormat";
import { GlassSurface } from "./StoryGlass";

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

/** The dark stage the activity sits on: deep navy into plum, lit from the corner. */
const STAGE = ["#1E1B4B", "#4A1038"] as const;

/** One number in a glass tile at the top: seen, likes, votes or answers. */
function StatTile({ icon, value, label, accent }: { icon: keyof typeof Ionicons.glyphMap; value: number; label: string; accent: string }) {
  return (
    <GlassSurface radius={20} fill style={{ flex: 1, height: 96 }}>
      <View style={{ flex: 1, padding: 12, justifyContent: "space-between" }}>
        <Ionicons name={icon} size={18} color={accent} />
        <View>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, color: "#FFFFFF" }}>{value}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: "rgba(255,255,255,0.7)" }}>{label}</Text>
        </View>
      </View>
    </GlassSurface>
  );
}

/** A section heading on the stage: an icon, the title and a count pill. */
function SectionTitle({ icon, title, count }: { icon: keyof typeof Ionicons.glyphMap; title: string; count: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 20, marginBottom: 10, paddingHorizontal: 4 }}>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={15} color="#FFFFFF" />
      </View>
      <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.display, fontSize: 18, color: "#FFFFFF" }}>
        {title}
      </Text>
      <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: "rgba(255,92,138,0.25)" }}>
        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: "#FFB3D1" }}>{count}</Text>
      </View>
    </View>
  );
}

/** A person: their picture (with a heart when they liked), name, what they did and when. */
function PersonRow({ user, right, sub, liked = false, last = false }: { user: Person; right: string; sub?: string; liked?: boolean; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: sub ? "flex-start" : "center",
        gap: 12,
        paddingVertical: 11,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: "rgba(255,255,255,0.1)",
      }}
    >
      <View>
        <Avatar person={user} size={42} />
        {liked && (
          <View
            style={{
              position: "absolute",
              right: -4,
              bottom: -4,
              width: 21,
              height: 21,
              borderRadius: 11,
              backgroundColor: "#FF3B5C",
              borderWidth: 2,
              borderColor: "#2A1240",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="heart" size={11} color="#FFFFFF" />
          </View>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: "#FFFFFF" }}>
          @{user.username}
        </Text>
        {!!sub && <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.9)", marginTop: 4 }}>{sub}</Text>}
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: "rgba(255,255,255,0.55)" }}>{right}</Text>
    </View>
  );
}

/** Someone's answer to a poll, as a bar: how many and what share of the votes. */
function PollBar({ label, count, total }: { label: string; count: number; total: number }) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: "#FFFFFF" }}>
          {label}
        </Text>
        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: "#FFB3D1" }}>
          {count} · {pct}%
        </Text>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <LinearGradient colors={["#FF8FB8", "#D6337A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 10, width: `${pct}%`, borderRadius: 5 }} />
      </View>
    </View>
  );
}

/** The people who picked an answer, as overlapping pictures. */
function AvatarStack({ people }: { people: Person[] }) {
  if (people.length === 0) {
    return <Text style={{ fontFamily: fonts.body, fontSize: 12, color: "rgba(255,255,255,0.5)" }}>No votes yet</Text>;
  }
  const shown = people.slice(0, 6);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {shown.map((person, index) => (
        <View key={person.userId} style={{ marginLeft: index === 0 ? 0 : -8, borderRadius: 16, borderWidth: 2, borderColor: "#2A1240" }}>
          <Avatar person={person} size={26} />
        </View>
      ))}
      {people.length > shown.length && (
        <Text style={{ marginLeft: 8, fontFamily: fonts.bodyBold, fontSize: 12, color: "rgba(255,255,255,0.7)" }}>+{people.length - shown.length}</Text>
      )}
    </View>
  );
}

/** Nothing yet: a quiet glass badge and a line. */
function Empty({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ alignItems: "center", gap: 8, paddingVertical: 18 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={20} color="rgba(255,255,255,0.7)" />
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>{text}</Text>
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
          <View style={{ margin: 12, height: 240, borderRadius: 26, backgroundColor: STAGE[0], alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color="#FF8FB8" />
          </View>
        )
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 28 }}>
          <LinearGradient colors={STAGE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 16 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, color: "#FFFFFF" }}>Your story, today</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: "rgba(255,255,255,0.65)", marginTop: 2, marginBottom: 14 }}>
              How people are reacting
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <StatTile icon="eye-outline" value={data.views.length} label="Seen" accent="#9EC9FF" />
              <StatTile icon="heart" value={data.likes.length} label="Likes" accent="#FF5C8A" />
              {hasQuestion ? (
                <StatTile icon="chatbubble-ellipses-outline" value={data.answers.length} label="Answers" accent="#FFD27A" />
              ) : polls.length > 0 ? (
                <StatTile icon="bar-chart-outline" value={data.votes.length} label="Votes" accent="#FFD27A" />
              ) : null}
            </View>
          </LinearGradient>

          <SectionTitle icon="eye-outline" title="Seen by" count={data.views.length} />
          <GlassSurface radius={22}>
            <View style={{ paddingHorizontal: 14 }}>
              {data.views.length === 0 ? (
                <Empty icon="eye-off-outline" text="Nobody has seen it yet." />
              ) : (
                data.views.map((v, index) => (
                  <PersonRow
                    key={`view-${v.user.userId}`}
                    user={v.user}
                    right={timeAgo(v.at)}
                    liked={v.liked}
                    last={index === data.views.length - 1}
                  />
                ))
              )}
            </View>
          </GlassSurface>

          <SectionTitle icon="heart-outline" title="Likes" count={data.likes.length} />
          <GlassSurface radius={22}>
            <View style={{ paddingHorizontal: 14 }}>
              {data.likes.length === 0 ? (
                <Empty icon="heart-dislike-outline" text="No likes yet." />
              ) : (
                data.likes.map((l, index) => (
                  <PersonRow key={`like-${l.user.userId}`} user={l.user} right={timeAgo(l.at)} liked last={index === data.likes.length - 1} />
                ))
              )}
            </View>
          </GlassSurface>

          {polls.map((poll) => {
            const votes = data.votes.filter((v) => v.stickerId === poll.id);
            return (
              <View key={poll.id}>
                <SectionTitle icon="bar-chart-outline" title={poll.question || "Poll"} count={votes.length} />
                <GlassSurface radius={22}>
                  <View style={{ padding: 16, gap: 18 }}>
                    {poll.options.map((option, index) => {
                      const these = votes.filter((v) => v.choice === index);
                      return (
                        <View key={index} style={{ gap: 8 }}>
                          <PollBar label={option} count={these.length} total={votes.length} />
                          <AvatarStack people={these.map((v) => v.user)} />
                        </View>
                      );
                    })}
                  </View>
                </GlassSurface>
              </View>
            );
          })}

          {hasQuestion && (
            <View>
              <SectionTitle icon="chatbubble-ellipses-outline" title="Answers" count={data.answers.length} />
              <GlassSurface radius={22}>
                <View style={{ paddingHorizontal: 14 }}>
                  {data.answers.length === 0 ? (
                    <Empty icon="chatbubble-outline" text="No answers yet." />
                  ) : (
                    data.answers.map((a, index) => (
                      <PersonRow key={a.id} user={a.user} right={timeAgo(a.at)} sub={`“${a.body}”`} last={index === data.answers.length - 1} />
                    ))
                  )}
                </View>
              </GlassSurface>
            </View>
          )}

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 22 }}>
            <Ionicons name="lock-closed-outline" size={13} color="rgba(255,255,255,0.6)" />
            <Text style={{ fontFamily: fonts.body, fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
              Only you can see this. It goes with your story after 24 hours.
            </Text>
          </View>
        </ScrollView>
      )}
    </Sheet>
  );
}
