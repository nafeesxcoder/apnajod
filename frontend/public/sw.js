self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Apnajoda";
  const body = data.body || "You have a new notification";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: self.registration.scope + "icon-192.png",
      data: { conversationId: data.conversationId, postId: data.postId, storyUserId: data.storyUserId, ludoGameId: data.ludoGameId },
      // One notification per chat, and one per post (a new like replaces
      // the last "liked your post" instead of stacking up).
      tag: data.conversationId
        ? `chat-${data.conversationId}`
        : data.postId
          ? `post-${data.postId}`
          : data.ludoGameId
          ? `ludo-${data.ludoGameId}`
          : undefined,
      renotify: !!(data.conversationId || data.postId),
      // A chat set to Silent comes in without a sound.
      silent: !!data.silent,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const conversationId =
    event.notification.data && event.notification.data.conversationId;
  // A like or comment on your post opens that post.
  const postId = event.notification.data && event.notification.data.postId;
  // A story like, mention or close-friends story opens that person's stories.
  const storyUserId = event.notification.data && event.notification.data.storyUserId;
  // A Ludo invite opens that game room.
  const ludoGameId = event.notification.data && event.notification.data.ludoGameId;
  // The app lives under its scope (/app/ on the site), not at the root website.
  const base = self.registration.scope;
  const target = conversationId
    ? `${base}?chat=${encodeURIComponent(conversationId)}`
    : postId
      ? `${base}?post=${encodeURIComponent(postId)}`
      : storyUserId
        ? `${base}?story=${encodeURIComponent(storyUserId)}`
        : ludoGameId
          ? `${base}?ludo=${encodeURIComponent(ludoGameId)}`
          : base;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        // Only the app's own windows: a website tab is not the app.
        const clientList = windows.filter((client) => client.url.startsWith(base));
        // App already open: don't reload it, tell it which chat to open.
        for (const client of clientList) {
          if ("focus" in client) {
            if (conversationId)
              client.postMessage({ type: "open-chat", conversationId });
            else if (postId) client.postMessage({ type: "open-post", postId });
            else if (storyUserId) client.postMessage({ type: "open-story", storyUserId });
            else if (ludoGameId) client.postMessage({ type: "open-ludo", ludoGameId });
            return client.focus();
          }
        }
        // App closed: open it straight onto that chat.
        if (self.clients.openWindow) return self.clients.openWindow(target);
      }),
  );
});

// Chrome and Edge only offer "Install" for an app whose service worker has a
// fetch handler. This one does nothing, so every request still goes to the network.
self.addEventListener("fetch", () => {});
