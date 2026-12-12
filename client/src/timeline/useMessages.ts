import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiResponse, api } from "../api";
import { advanceWindow, mergeMessages, type LocalMessage } from "./messages";

type State = ApiResponse<typeof api, "getState">;
type Message = State["messages"][number];
const empty: Message[] = [];

export function useMessages(state: State | undefined, pages: Message[], senderId?: number) {
  const latest = state?.messages ?? empty;
  const [windowState, setWindowState] = useState({ previous: latest, history: empty });
  const [local, setLocal] = useState<LocalMessage[]>([]);
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const urls = new Set(local.flatMap(({ row }) => row.media?.url ? [row.media.url] : []));
    for (const url of previews.current) if (!urls.has(url)) URL.revokeObjectURL(url);
    previews.current = urls;
  }, [local]);
  useEffect(() => () => {
    for (const url of previews.current) URL.revokeObjectURL(url);
  }, []);
  const [confirmedKeys, setConfirmedKeys] = useState<ReadonlyMap<number, number>>(() => new Map());
  const [sendFloor, setSendFloor] = useState(0);
  let retained = windowState.history;
  if (windowState.previous !== latest) {
    const slidOut = advanceWindow(windowState.previous, latest, state?.hasMoreMessages ?? false);
    if (slidOut.length) retained = [...retained, ...slidOut];
    setWindowState({ previous: latest, history: retained });
  }
  const history = useMemo(() => pages.length ? [...pages, ...retained] : retained, [pages, retained]);
  const merged = useMemo(() => mergeMessages(history, latest, local, senderId, sendFloor),
    [history, latest, local, senderId, sendFloor]);

  // Retire confirmed optimistic payloads as soon as their server rows
  // are present. Preserve the React key after the payload is retired.
  const delivered = local.filter(({ confirmedId }) =>
    confirmedId != null && (latest.some((row) => row.id === confirmedId) ||
      history.some((row) => row.id === confirmedId)),
  );
  if (delivered.length) {
    const nextKeys = new Map(confirmedKeys);
    for (const { confirmedId, row } of delivered) nextKeys.set(confirmedId!, row.id);
    setConfirmedKeys(nextKeys);
    setLocal(local.filter((entry) => !delivered.includes(entry)));
  }

  const keys = useMemo(() => merged.keys.size ? new Map([...confirmedKeys, ...merged.keys]) : confirmedKeys,
    [confirmedKeys, merged.keys]);
  return { rows: merged.rows, keys, setLocal, setSendFloor };
}
