import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import type { Message } from '@logbook/shared/types';
import { stripFlagContext } from '@logbook/shared/flag-message';
import { chatPlaceholder, chatRowsNewestFirst, LOAD_EARLIER_FAILED, type ChatRow } from '@logbook/shared/chat-rows';
import { UserAvatar } from '@/components/UserAvatar';
import { haptic } from '@/lib/haptics';
import { useAnnounce } from '@/lib/a11y';

/** Server-side cap on message content (sendMessageSchema) */
const MAX_MESSAGE_LENGTH = 5000;
const NEAR_BOTTOM_THRESHOLD = 100;
const FULL = 20;
const FLAT = 4;

interface ChatViewProps {
  /** Oldest first, as apiMessagesToMessages returns them */
  messages: Message[];
  currentUserId: string;
  peerName: string;
  /** The peer's photo, shown wherever their monogram would be */
  peerAvatarUrl?: string | null;
  onSendMessage: (content: string) => Promise<void>;
  hasEarlier?: boolean;
  onLoadEarlier?: () => Promise<void>;
  isLoadingEarlier?: boolean;
  conversationStarters?: string[];
}

type Row = ChatRow;

/**
 * Messenger-style bubble corners, same rule as the web: the tail side is the
 * trailing edge for outgoing, leading for incoming; first-in-group gets a
 * full top and last-in-group a full bottom on that side.
 */
function bubbleRadius(isCurrentUser: boolean, first: boolean, last: boolean) {
  return isCurrentUser
    ? { borderTopLeftRadius: FULL, borderBottomLeftRadius: FULL, borderTopRightRadius: first ? FULL : FLAT, borderBottomRightRadius: last ? FULL : FLAT }
    : { borderTopRightRadius: FULL, borderBottomRightRadius: FULL, borderTopLeftRadius: first ? FULL : FLAT, borderBottomLeftRadius: last ? FULL : FLAT };
}

/**
 * The client's chat with their coach: the web's ChatView in its 'brand'
 * voice: ink outgoing bubbles, the coach's avatar beside incoming groups,
 * date separators, a Seen receipt, the "N new" pill, and the volt send.
 * The list is inverted (newest at the bottom, pinned) so the keyboard and
 * new messages behave the way a native chat does.
 */
export function ChatView({
  messages,
  currentUserId,
  peerName,
  peerAvatarUrl,
  onSendMessage,
  hasEarlier,
  onLoadEarlier,
  isLoadingEarlier,
  conversationStarters,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [unseenCount, setUnseenCount] = useState(0);
  const [sendError, setSendError] = useState<string | null>(null);
  useAnnounce(sendError);
  const listRef = useRef<FlatList<Row>>(null);
  const inputRef = useRef<TextInput>(null);
  const nearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);
  const justSentRef = useRef(false);
  // Older pages arriving above must not count as new messages
  const suppressRef = useRef(false);
  const peerFirst = peerName.split(' ')[0];

  // `messages` arrive oldest first (apiMessagesToMessages); the inverted
  // list wants rows newest first, with grouping worked out oldest first
  const rows = useMemo<Row[]>(() => chatRowsNewestFirst(messages), [messages]);

  // New messages while scrolled up → count them for the pill instead of yanking the view.
  const count = messages.length;
  if (count !== prevCountRef.current) {
    const added = count - prevCountRef.current;
    prevCountRef.current = count;
    if (added > 0 && suppressRef.current) {
      suppressRef.current = false;
    } else if (added > 0) {
      if (justSentRef.current || nearBottomRef.current) {
        justSentRef.current = false;
        setTimeout(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), 50);
      } else {
        setTimeout(() => setUnseenCount((n) => n + added), 0);
      }
    }
  }

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Inverted list: offset 0 is the bottom of the conversation
    const wasNear = nearBottomRef.current;
    nearBottomRef.current = e.nativeEvent.contentOffset.y <= NEAR_BOTTOM_THRESHOLD;
    if (!wasNear && nearBottomRef.current) setUnseenCount(0);
  }, []);

  const scrollToBottom = () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    setUnseenCount(0);
    nearBottomRef.current = true;
  };

  const send = async () => {
    const content = draft.trim();
    if (!content) return;
    haptic.tap();
    justSentRef.current = true;
    setDraft('');
    setSendError(null);
    try {
      await onSendMessage(content);
    } catch {
      // Restore the draft so a failed send never eats the message
      haptic.error();
      setDraft(content);
      setSendError('Message failed to send. Please try again.');
    }
  };

  const hasInput = draft.trim().length > 0;

  const renderRow = ({ item }: { item: Row }) => {
    const { message, showDateSep, isFirstInGroup, isLastInGroup, isNewest, msgDate } = item;
    const mine = message.senderId === currentUserId;
    const ctx = message.exerciseContext;
    return (
      <View>
        {showDateSep ? (
          <View className="items-center py-4">
            <Text className="font-mono-medium text-[10px] uppercase tracking-[1.6px] text-muted-foreground">{format(msgDate, 'EEEE, MMM d')}</Text>
          </View>
        ) : null}
        <View className={`flex-row items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${isFirstInGroup ? 'mt-4' : 'mt-[5px]'}`}>
          {!mine ? (
            <View className="w-7">
              {isLastInGroup ? (
                <UserAvatar name={peerName} avatarUrl={peerAvatarUrl} size={28} textSize={10} />
              ) : null}
            </View>
          ) : null}
          <View className={`max-w-[80%] gap-[5px] ${mine ? 'items-end' : 'items-start'}`}>
            {ctx ? (
              // The exercise sits above the bubble as its own outlined
              // attachment, the way a link preview does. Nesting it inside
              // the ink bubble stacked a panel on a bubble on a card.
              <View
                className="flex-row items-start gap-3 border border-border p-3"
                style={bubbleRadius(mine, isFirstInGroup, false)}
              >
                {/* The usual attachment row: a square mark on the left, one
                    text column on the right, equal padding all round. Volt
                    tile with the flag the client tapped in the workout. */}
                <View className="h-10 w-10 items-center justify-center rounded-lg bg-brand">
                  <Feather name="flag" size={16} color="#1e2702" />
                </View>
                {/* Three steps, one edge: title, data line in mono, the
                    client's note. Title and data line match the tile's height. */}
                <View className="shrink">
                  <Text className="font-sans-semibold text-[15px] leading-5 tracking-tight text-foreground" numberOfLines={1}>{ctx.exerciseName}</Text>
                  <Text className="mt-0.5 font-mono text-xs leading-4 text-muted-foreground">
                    {ctx.prescription} · {ctx.setsCompleted}/{ctx.totalSets} sets
                  </Text>
                  {ctx.flagNote ? (
                    <Text className="mt-2 font-sans text-[13px] leading-[18px] text-foreground/70">“{ctx.flagNote}”</Text>
                  ) : null}
                </View>
              </View>
            ) : null}
            <View
              className={`px-4 py-2.5 ${mine ? 'bg-foreground' : 'bg-muted/50'}`}
              style={bubbleRadius(mine, isFirstInGroup && !ctx, isLastInGroup)}
            >
              <Text className={`font-sans text-[15px] leading-[23px] ${mine ? 'text-background' : 'text-foreground'}`}>{ctx ? stripFlagContext(message.content) : message.content}</Text>
            </View>
          </View>
        </View>
        {isLastInGroup ? (
          <Text className={`mt-1.5 font-mono text-[10px] text-muted-foreground ${mine ? 'pr-0.5 text-right' : 'pl-9 text-left'}`}>
            {format(msgDate, 'h:mm a')}
            {mine && isNewest && message.read ? ' · Seen' : ''}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <View className="flex-1">
      {messages.length === 0 ? (
        <View className="flex-1 items-center justify-center px-6 py-8">
          <View className="relative mb-3">
            <UserAvatar name={peerName} avatarUrl={peerAvatarUrl} size={56} textSize={18} />
            <View className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background bg-brand" />
          </View>
          <Text className="mb-2 font-mono text-[10px] uppercase tracking-[1.6px] text-muted-foreground">Direct line</Text>
          <Text accessibilityRole="header" className="font-sans-bold text-lg tracking-tight text-foreground">Talk to {peerFirst}</Text>
          <Text className="mt-2 max-w-[280px] text-center font-sans text-sm leading-5 text-muted-foreground">
            Questions, wins, sore spots: it all helps {peerFirst} coach you better.
          </Text>
          {conversationStarters?.length ? (
            <View className="mt-4 flex-row flex-wrap justify-center gap-2 pt-2">
              {conversationStarters.map((starter) => (
                <Pressable
                  key={starter}
                  accessibilityRole="button"
                  onPress={() => {
                    setDraft(starter);
                    inputRef.current?.focus();
                  }}
                  className="min-h-[44px] justify-center rounded-full bg-muted/60 px-3.5 py-2 active:bg-brand"
                >
                  <Text className="font-sans-bold text-[11px] uppercase tracking-[0.5px] text-foreground">{starter}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={rows}
          inverted
          keyExtractor={(row) => row.message.id}
          renderItem={renderRow}
          onScroll={onScroll}
          scrollEventThrottle={64}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          // Inverted: the footer renders at the top of the conversation
          ListFooterComponent={
            hasEarlier && onLoadEarlier ? (
              <View className="items-center pb-2 pt-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    suppressRef.current = true;
                    onLoadEarlier().catch(() => {
                      haptic.error();
                      Alert.alert(LOAD_EARLIER_FAILED);
                    });
                  }}
                  disabled={isLoadingEarlier} className="rounded-full bg-muted/60 px-3.5 py-2 active:opacity-70">
                  <Text className="font-mono-bold text-[10px] uppercase tracking-[1.5px] text-muted-foreground">
                    {isLoadingEarlier ? 'Loading…' : 'Show earlier'}
                  </Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      )}

      {unseenCount > 0 ? (
        <View className="absolute inset-x-0 bottom-[68px] items-center">
          <Pressable onPress={scrollToBottom} accessibilityRole="button" accessibilityHint="Scrolls to the newest messages" className="min-h-[44px] flex-row items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 active:opacity-80">
            <Feather name="chevron-down" size={12} color="#1e2702" />
            <Text className="font-sans-bold text-[10px] uppercase tracking-[1.5px] text-brand-foreground">{unseenCount === 1 ? '1 new' : `${unseenCount} new`}</Text>
          </Pressable>
        </View>
      ) : null}

      <View className="border-t border-border/50 px-4 py-2.5">
        {sendError ? <Text className="mb-1.5 font-sans text-xs text-destructive-text">{sendError}</Text> : null}
        <View className="flex-row items-end gap-2">
          <View className="min-h-[44px] flex-1 justify-center rounded-[22px] bg-muted/40 px-4">
            {/* Wraps and grows like the web composer; return still sends */}
            <TextInput
              ref={inputRef}
              multiline
              submitBehavior="submit"
              className="max-h-[132px] py-2.5 font-sans text-base text-foreground"
              placeholder={chatPlaceholder(peerFirst)}
              placeholderTextColor="#737373"
              value={draft}
              onChangeText={setDraft}
              maxLength={MAX_MESSAGE_LENGTH}
              returnKeyType="send"
              onSubmitEditing={send}
              accessibilityLabel={`Message to ${peerName}`}
            />
          </View>
          <Pressable
            onPress={send}
            disabled={!hasInput}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            className={`mb-0.5 h-10 w-10 items-center justify-center rounded-full ${hasInput ? 'bg-brand active:opacity-80' : 'bg-muted/40'}`}
            style={{ transform: [{ scale: hasInput ? 1 : 0.9 }] }}
          >
            <Feather name="send" size={16} color={hasInput ? '#1e2702' : '#c4c4c4'} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
