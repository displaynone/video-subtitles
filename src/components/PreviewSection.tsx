import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { X } from "lucide-react";
import JASSUB from "jassub";
import { AssFormatSection } from "./AssFormatSection";
import { useAppStore } from "../store/appStore";

type SubtitleItem = {
	id: string;
	dialogueIndex: number;
	startLabel: string;
	endLabel: string;
	start: number;
	end: number;
	text: string;
	timedWords: Array<{ word: string; durationCs: number; bg?: string | null }>;
	phraseStart: number;
	phraseEnd: number;
	phraseWords: Array<{ word: string; start: number; end: number; bg?: string | null }>;
	activePhraseWordIndex: number;
};

type PendingSubtitleUpdate = {
	text: string;
	wordTokens?: Array<{ text: string; durationCs: number; bg?: string | null }>;
};

function filePathToUrl(rawPath: string) {
	const normalized = rawPath.replace(/\\/g, "/");
	if (/^[a-zA-Z]:\//.test(normalized)) {
		return `file:///${encodeURI(normalized)}`;
	}

	if (normalized.startsWith("/")) {
		return `file://${encodeURI(normalized)}`;
	}

	return rawPath;
}

function resolveRendererAsset(path: string): string {
	if (typeof window === "undefined") {
		return path;
	}
	return new URL(path, window.location.href).href;
}

function parseAssTimecode(value: string): number {
	const match = value.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})[.](\d{1,2})$/);
	if (!match) {
		return NaN;
	}
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	const seconds = Number(match[3]);
	const centiseconds = Number(match[4]);
	return hours * 3600 + minutes * 60 + seconds + centiseconds / 100;
}

function stripAssTags(text: string): string {
	return text
		.replace(/\{[^}]*\}/g, "")
		.replace(/\\N/g, "\n")
		.replace(/\\n/g, "\n")
		.replace(/\\h/g, " ")
		.trim();
}

function assColorToHex(value: string): string | null {
	const clean = value.replace(/&/g, "").replace(/^H/i, "").replace(/^&H/i, "").toUpperCase();
	if (!/^[0-9A-F]{6}$/.test(clean)) {
		return null;
	}
	const bb = clean.slice(0, 2);
	const gg = clean.slice(2, 4);
	const rr = clean.slice(4, 6);
	return `#${rr}${gg}${bb}`.toLowerCase();
}

function parseKaraokeWords(text: string): Array<{ word: string; durationCs: number; bg?: string | null }> {
	const words: Array<{ word: string; durationCs: number; bg?: string | null }> = [];
	const regex = /\{([^}]*)\}([^{}]*)/gi;
	for (const match of text.matchAll(regex)) {
		const tags = String(match[1] || "");
		const kMatch = tags.match(/\\k(\d+)/i);
		if (!kMatch) {
			continue;
		}
		const durationCs = Number(kMatch[1]);
		const bgMatch = tags.match(/\\4c&H([0-9A-Fa-f]{6})&/i);
		const bg = bgMatch ? assColorToHex(bgMatch[1]) : null;
		const word = String(match[2] || "").trim();
		if (!Number.isFinite(durationCs) || durationCs <= 0 || !word) {
			continue;
		}
		words.push({ word, durationCs, bg });
	}
	return words;
}

function buildPhraseWords(
	start: number,
	end: number,
	text: string,
	timedWords: Array<{ word: string; durationCs: number; bg?: string | null }>,
): Array<{ word: string; start: number; end: number; bg?: string | null }> {
	if (timedWords.length > 0) {
		let cursor = start;
		return timedWords.map((item) => {
			const duration = Math.max(0.01, item.durationCs / 100);
			const next = Math.min(end, cursor + duration);
			const wordItem = {
				word: item.word,
				start: cursor,
				end: Math.max(cursor + 0.01, next),
				bg: item.bg ?? null,
			};
			cursor = wordItem.end;
			return wordItem;
		});
	}

	const plainWords = text.split(/\s+/).map((item) => item.trim()).filter(Boolean);
	if (plainWords.length === 0) {
		return [];
	}

	const totalDuration = Math.max(0.01, end - start);
	const perWordDuration = totalDuration / plainWords.length;
	return plainWords.map((word, index) => {
		const wordStart = start + perWordDuration * index;
		const wordEnd = index === plainWords.length - 1 ? end : wordStart + perWordDuration;
		return {
			word,
			start: wordStart,
			end: Math.max(wordStart + 0.01, wordEnd),
			bg: null,
		};
	});
}

type ParsedCue = {
	id: string;
	dialogueIndex: number;
	startLabel: string;
	endLabel: string;
	start: number;
	end: number;
	text: string;
	timedWords: Array<{ word: string; durationCs: number; bg?: string | null }>;
	segmentId: string | null;
};

function parseAssSubtitles(assContent: string): SubtitleItem[] {
	const lines = assContent.split(/\r?\n/);
	let inEvents = false;
	let formatFields: string[] = [];
	let dialogueIndex = -1;
	const cues: ParsedCue[] = [];

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line || line.startsWith(";")) {
			continue;
		}

		if (line.startsWith("[")) {
			inEvents = line.toLowerCase() === "[events]";
			continue;
		}

		if (!inEvents) {
			continue;
		}

		if (line.toLowerCase().startsWith("format:")) {
			formatFields = line
				.slice(line.indexOf(":") + 1)
				.split(",")
				.map((field) => field.trim().toLowerCase());
			continue;
		}

		if (
			!line.toLowerCase().startsWith("dialogue:") ||
			formatFields.length === 0
		) {
			continue;
		}
		dialogueIndex += 1;

		const payload = line.slice(line.indexOf(":") + 1);
		const values: string[] = [];
		let cursor = 0;
		for (let i = 0; i < formatFields.length - 1; i += 1) {
			const commaIndex = payload.indexOf(",", cursor);
			if (commaIndex === -1) {
				break;
			}
			values.push(payload.slice(cursor, commaIndex).trim());
			cursor = commaIndex + 1;
		}
		values.push(payload.slice(cursor).trim());
		if (values.length !== formatFields.length) {
			continue;
		}

		const fieldIndex = (name: string) =>
			formatFields.findIndex((field) => field === name);
		const startIdx = fieldIndex("start");
		const endIdx = fieldIndex("end");
		const textIdx = fieldIndex("text");
		const nameIdx = fieldIndex("name");
		if (startIdx === -1 || endIdx === -1 || textIdx === -1) {
			continue;
		}

		const startLabel = values[startIdx];
		const endLabel = values[endIdx];
		const start = parseAssTimecode(startLabel);
		const end = parseAssTimecode(endLabel);
		const rawText = values[textIdx];
		const timedWords = parseKaraokeWords(rawText);
		const text = timedWords.length > 0
			? timedWords.map((item) => item.word).join(" ")
			: stripAssTags(rawText);
		if (!Number.isFinite(start) || !Number.isFinite(end) || !text) {
			continue;
		}

		cues.push({
			id: `${startLabel}-${endLabel}-${cues.length}`,
			dialogueIndex,
			startLabel,
			endLabel,
			start,
			end,
			text,
			timedWords,
			segmentId: nameIdx >= 0 ? values[nameIdx] || null : null,
		});
	}

	const bySegment = new Map<string, ParsedCue[]>();
	for (const cue of cues) {
		if (!cue.segmentId) {
			continue;
		}
		const current = bySegment.get(cue.segmentId) ?? [];
		current.push(cue);
		bySegment.set(cue.segmentId, current);
	}

	return cues.map((cue) => {
		const grouped = cue.segmentId ? bySegment.get(cue.segmentId) ?? [cue] : [cue];
		const phraseStart = grouped[0]?.start ?? cue.start;
		const phraseEnd = grouped[grouped.length - 1]?.end ?? cue.end;
		const phraseWords =
			grouped.length > 1
				? grouped.flatMap((item) =>
						buildPhraseWords(item.start, item.end, item.text, item.timedWords),
					)
				: buildPhraseWords(cue.start, cue.end, cue.text, cue.timedWords);
		const activePhraseWordIndex = grouped.length > 1
			? Math.max(0, grouped.findIndex((item) => item.dialogueIndex === cue.dialogueIndex))
			: 0;

		return {
			...cue,
			phraseStart,
			phraseEnd,
			phraseWords,
			activePhraseWordIndex,
		};
	});
}

function calculatePreviewScale(video: HTMLVideoElement): number {
	if (!video.videoWidth || !video.videoHeight) {
		return 1;
	}

	const boxWidth = video.clientWidth;
	const boxHeight = video.clientHeight;
	if (!boxWidth || !boxHeight) {
		return 1;
	}

	const sourceAspect = video.videoWidth / video.videoHeight;
	const boxAspect = boxWidth / boxHeight;
	let renderedWidth = boxWidth;
	let renderedHeight = boxHeight;

	if (boxAspect > sourceAspect) {
		renderedHeight = boxHeight;
		renderedWidth = renderedHeight * sourceAspect;
	} else {
		renderedWidth = boxWidth;
		renderedHeight = renderedWidth / sourceAspect;
	}

	const scaleX = renderedWidth / video.videoWidth;
	const scaleY = renderedHeight / video.videoHeight;
	return Math.max(0.01, Math.min(scaleX, scaleY));
}

function formatTimelineTime(totalSeconds: number): string {
	if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
		return "00:00:00.000";
	}
	const milliseconds = Math.round(totalSeconds * 1000);
	const hours = Math.floor(milliseconds / 3_600_000);
	const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
	const seconds = Math.floor((milliseconds % 60_000) / 1000);
	const ms = milliseconds % 1000;
	return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function formatPlayerTime(totalSeconds: number): string {
	if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
		return "00:00:00";
	}
	const seconds = Math.floor(totalSeconds);
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const remainder = seconds % 60;
	return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function normalizeSearchText(value: string): string {
	return value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();
}

function renderHighlightedText(text: string, query: string) {
	const trimmedQuery = query.trim();
	if (!trimmedQuery) {
		return text;
	}
	const safeQuery = trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const segments = text.split(new RegExp(`(${safeQuery})`, "gi"));

	return segments.map((segment, index) =>
		segment.toLowerCase() === trimmedQuery.toLowerCase() ? (
			<mark
				key={`${segment}-${index}`}
				className="rounded bg-amber-300/80 px-0.5 text-slate-950"
			>
				{segment}
			</mark>
		) : (
			<span key={`${segment}-${index}`}>{segment}</span>
		),
	);
}

function getEditableTimedWords(subtitle: SubtitleItem) {
	if (subtitle.timedWords.length > 0) {
		return subtitle.timedWords.map((word) => ({
			word: word.word,
			durationCs: word.durationCs,
			bg: word.bg ?? null,
		}));
	}

	const plainWords = subtitle.text
		.split(/\s+/)
		.map((word) => word.trim())
		.filter(Boolean);
	if (plainWords.length === 0) {
		return [];
	}

	const totalDurationCs = Math.max(1, Math.round((subtitle.end - subtitle.start) * 100));
	const baseDuration = Math.max(1, Math.floor(totalDurationCs / plainWords.length));
	const remainder = Math.max(0, totalDurationCs - baseDuration * plainWords.length);

	return plainWords.map((word, index) => ({
		word,
		durationCs: baseDuration + (index === plainWords.length - 1 ? remainder : 0),
		bg: null as string | null,
	}));
}

function getActiveTimedWordIndex(
	subtitle: SubtitleItem,
	currentTime: number,
	words: Array<{ word: string; durationCs: number; bg?: string | null }>,
) {
	if (words.length === 0) {
		return -1;
	}

	let cursor = subtitle.start;
	for (let index = 0; index < words.length; index += 1) {
		const durationSeconds = Math.max(0.01, words[index].durationCs / 100);
		const next = index === words.length - 1 ? subtitle.end : Math.min(subtitle.end, cursor + durationSeconds);
		if (currentTime >= cursor && currentTime <= next) {
			return index;
		}
		cursor = next;
	}

	if (currentTime < subtitle.start || currentTime > subtitle.end) {
		return -1;
	}

	return words.length - 1;
}

export function PreviewSection() {
	const form = useAppStore((state) => state.form);
	const searchQuery = useAppStore((state) => state.searchQuery);
	const assReloadToken = useAppStore((state) => state.assReloadToken);
	const systemFonts = useAppStore((state) => state.systemFonts);
	const logs = useAppStore((state) => state.logs);
	const running = useAppStore((state) => state.running);
	const status = useAppStore((state) => state.status);
	const previewHint = useAppStore((state) => state.previewHint);
	const aspectRatio = useAppStore((state) => state.aspectRatio);
	const setField = useAppStore((state) => state.setField);
	const setPreviewHint = useAppStore((state) => state.setPreviewHint);
	const setAspectRatio = useAppStore((state) => state.setAspectRatio);

	const hasVideo = Boolean(form.videoPath.trim());
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const subtitleCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const jassubRef = useRef<JASSUB | null>(null);
	const jassubVideoPathRef = useRef("");
	const previewTokenRef = useRef(0);
	const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
	const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const saveInFlightRef = useRef(false);
	const pendingUpdatesRef = useRef<Record<string, PendingSubtitleUpdate>>({});
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const [previewScale, setPreviewScale] = useState(1);
	const [assContent, setAssContent] = useState("");
	const [jassubReady, setJassubReady] = useState(false);
	const [subtitles, setSubtitles] = useState<SubtitleItem[]>([]);
	const [selectedSubtitleId, setSelectedSubtitleId] = useState<string | null>(null);
	const [pendingUpdates, setPendingUpdates] = useState<Record<string, PendingSubtitleUpdate>>({});
	const [saveTick, setSaveTick] = useState(0);
	const [reloadTick, setReloadTick] = useState(0);
	const [isSaving, setIsSaving] = useState(false);
	const [saveError, setSaveError] = useState("");
	const [backupInfo, setBackupInfo] = useState("");
	const [logsCollapsed, setLogsCollapsed] = useState(false);
	const [subtitleStatus, setSubtitleStatus] = useState(
		"Selecciona un archivo ASS para ver la lista.",
	);

	const previewStyle = useMemo<{
		subtitle: CSSProperties;
		overlay: CSSProperties;
	}>(() => {
		const scale = Math.max(0.01, previewScale);
		const align = form.alignment;
		const overlayAlignItems = [7, 8, 9].includes(align)
			? "flex-start"
			: [4, 5, 6].includes(align)
				? "center"
				: "flex-end";
		const overlayJustify = [1, 4, 7].includes(align)
			? "flex-start"
			: [3, 6, 9].includes(align)
				? "flex-end"
				: "center";
		const subtitleAlign = [1, 4, 7].includes(align)
			? "left"
			: [3, 6, 9].includes(align)
				? "right"
				: "center";
		const textDecoration = [
			form.underline ? "underline" : "",
			form.strikeOut ? "line-through" : "",
		]
			.filter(Boolean)
			.join(" ");
		const outlinePx = Math.max(0, form.outline) * scale;
		const shadowPx = Math.max(0, form.shadow) * scale;

		return {
			subtitle: {
				color: form.primaryColor,
				fontSize: `${Math.max(1, form.fontSize * scale)}px`,
				fontWeight: form.bold ? 700 : 400,
				fontStyle: form.italic ? "italic" : "normal",
				textDecoration,
				WebkitTextStroke: `${outlinePx}px ${form.outlineColor}`,
				textShadow:
					shadowPx > 0
						? `0 ${shadowPx}px ${Math.max(1, shadowPx)}px ${form.backColor}`
						: "none",
				transform: `scale(${Math.max(0.01, form.scaleX) / 100}, ${Math.max(0.01, form.scaleY) / 100}) rotate(${form.angle}deg)`,
				letterSpacing: `${form.spacing * scale}px`,
				textAlign: subtitleAlign as "left" | "center" | "right",
				fontFamily: `'${form.fontFamily.trim() || "Roboto"}', sans-serif`,
			},
			overlay: {
				alignItems: overlayAlignItems as "flex-start" | "center" | "flex-end",
				justifyContent: overlayJustify as "flex-start" | "center" | "flex-end",
				paddingLeft: `${Math.max(0, form.marginL) * scale}px`,
				paddingRight: `${Math.max(0, form.marginR) * scale}px`,
				paddingTop: `${Math.max(0, form.marginV) * scale}px`,
				paddingBottom: `${Math.max(0, form.marginV) * scale}px`,
			},
		};
	}, [form, previewScale]);

	const activeSubtitleIndex = useMemo(() => {
		if (subtitles.length === 0) {
			return -1;
		}
		for (let i = 0; i < subtitles.length; i += 1) {
			const item = subtitles[i];
			if (currentTime >= item.start && currentTime <= item.end) {
				return i;
			}
		}
		return -1;
	}, [currentTime, subtitles]);
	const selectedSubtitleIndex = useMemo(() => {
		if (subtitles.length === 0) {
			return -1;
		}
		if (selectedSubtitleId) {
			const explicitIndex = subtitles.findIndex((item) => item.id === selectedSubtitleId);
			if (explicitIndex >= 0) {
				return explicitIndex;
			}
		}
		return activeSubtitleIndex >= 0 ? activeSubtitleIndex : 0;
	}, [activeSubtitleIndex, selectedSubtitleId, subtitles]);
	const activeSubtitleText =
		activeSubtitleIndex >= 0
			? (subtitles[activeSubtitleIndex]?.text ?? "")
			: "Sin subtitulo en este momento.";
	const matchedSubtitleIds = useMemo(() => {
		const normalizedQuery = normalizeSearchText(searchQuery);
		if (!normalizedQuery) {
			return new Set<string>();
		}
		return new Set(
			subtitles
				.filter((subtitle) => normalizeSearchText(subtitle.text).includes(normalizedQuery))
				.map((subtitle) => subtitle.id),
		);
	}, [searchQuery, subtitles]);
	const firstMatchedSubtitle = useMemo(() => {
		if (matchedSubtitleIds.size === 0) {
			return null;
		}
		return subtitles.find((subtitle) => matchedSubtitleIds.has(subtitle.id)) ?? null;
	}, [matchedSubtitleIds, subtitles]);

	useEffect(() => {
		if (selectedSubtitleIndex < 0) {
			return;
		}
		itemRefs.current[selectedSubtitleIndex]?.scrollIntoView({
			block: "nearest",
			inline: "center",
		});
	}, [selectedSubtitleIndex]);

	useEffect(() => {
		if (!firstMatchedSubtitle) {
			return;
		}
		setSelectedSubtitleId((current) =>
			current === firstMatchedSubtitle.id ? current : firstMatchedSubtitle.id,
		);
		const video = videoRef.current;
		if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
			return;
		}
		const nextTime = Math.max(0, Math.min(video.duration, firstMatchedSubtitle.start));
		if (Math.abs(video.currentTime - nextTime) > 0.05) {
			video.currentTime = nextTime;
		}
		setCurrentTime(nextTime);
	}, [firstMatchedSubtitle]);

	useEffect(() => {
		let cancelled = false;

		const loadSubtitles = async () => {
			const assPath = form.assPath.trim();
			if (!assPath) {
				setSubtitles([]);
				setAssContent("");
				pendingUpdatesRef.current = {};
				setPendingUpdates({});
				setSaveError("");
				setBackupInfo("");
				setSubtitleStatus("Selecciona un archivo ASS para ver la lista.");
				return;
			}

			setSubtitleStatus("Cargando subtitulos...");
			try {
				const content = await window.electronAPI.readAssFile(assPath);
				if (cancelled) {
					return;
				}
				setAssContent(content);
				const parsed = parseAssSubtitles(content);
				setSubtitles(parsed);
				setSelectedSubtitleId((current) => {
					if (current && parsed.some((item) => item.id === current)) {
						return current;
					}
					return parsed[0]?.id ?? null;
				});
				pendingUpdatesRef.current = {};
				setPendingUpdates({});
				setSaveError("");
				setBackupInfo("");
				setSubtitleStatus(
					parsed.length > 0
						? `${parsed.length} subtitulos cargados.`
						: "El archivo ASS no tiene dialogos validos.",
				);
			} catch (err) {
				if (cancelled) {
					return;
				}
				const message = err instanceof Error ? err.message : String(err);
				setSubtitles([]);
				setSelectedSubtitleId(null);
				setAssContent("");
				setSubtitleStatus(`No se pudo leer el ASS: ${message}`);
			}
		};

		void loadSubtitles();
		return () => {
			cancelled = true;
		};
	}, [form.assPath, reloadTick, assReloadToken]);

	useEffect(() => {
		const video = videoRef.current;
		const canvas = subtitleCanvasRef.current;
		if (!video || !canvas || !hasVideo || !assContent.trim()) {
			if (jassubRef.current) {
				void jassubRef.current.destroy().catch(() => {});
				jassubRef.current = null;
			}
			jassubVideoPathRef.current = "";
			setJassubReady(false);
			return;
		}

		let disposed = false;
		const initJassub = async () => {
			try {
				setJassubReady(false);
				const cleanVideoPath = form.videoPath.trim();
				const workerUrl = resolveRendererAsset("./jassub/worker/worker.js");
				const wasmUrl = resolveRendererAsset("./jassub/wasm/jassub-worker.wasm");
				const modernWasmUrl = resolveRendererAsset(
					"./jassub/wasm/jassub-worker-modern.wasm",
				);

				if (jassubRef.current && jassubVideoPathRef.current === cleanVideoPath) {
					await jassubRef.current.renderer.setTrack(assContent);
					if (!disposed) {
						setJassubReady(true);
					}
					return;
				}

				if (jassubRef.current) {
					await jassubRef.current.destroy().catch(() => {});
					jassubRef.current = null;
				}
				const instance = new JASSUB({
					video,
					canvas,
					subContent: assContent,
					workerUrl,
					wasmUrl,
					modernWasmUrl,
					defaultFont: form.fontFamily?.trim() || "sans-serif",
					queryFonts: false,
				});
				jassubRef.current = instance;
				jassubVideoPathRef.current = cleanVideoPath;
				await instance.ready;
				if (!disposed) {
					setJassubReady(true);
				}
			} catch (err) {
				console.error("[jassub] no se pudo inicializar", err);
				if (!disposed) {
					setJassubReady(false);
				}
			}
		};

		void initJassub();
		return () => {
			disposed = true;
			if (jassubRef.current) {
				void jassubRef.current.destroy().catch(() => {});
				jassubRef.current = null;
			}
			jassubVideoPathRef.current = "";
			setJassubReady(false);
		};
	}, [assContent, hasVideo, form.videoPath, form.fontFamily]);

	const persistPendingUpdates = async () => {
		if (saveInFlightRef.current) {
			return;
		}
		const assPath = form.assPath.trim();
		const entries = Object.entries(pendingUpdatesRef.current);
		if (!assPath || entries.length === 0) {
			return;
		}

		saveInFlightRef.current = true;
		setIsSaving(true);
		setSaveError("");
		let shouldContinue = false;

		const snapshot = Object.fromEntries(entries);
		try {
			const result = await window.electronAPI.updateAssSubtitles(
				assPath,
				Object.entries(snapshot).map(([dialogueIndex, update]) => ({
					dialogueIndex: Number(dialogueIndex),
					text: update.text,
					wordTokens: update.wordTokens,
				})),
			);

			if (result.backupPath) {
				setBackupInfo(`Backup creado: ${result.backupPath}`);
			}

			Object.entries(snapshot).forEach(([key, value]) => {
				const current = pendingUpdatesRef.current[key];
				if (current && JSON.stringify(current) === JSON.stringify(value)) {
					delete pendingUpdatesRef.current[key];
				}
			});
			setPendingUpdates({ ...pendingUpdatesRef.current });
			setReloadTick((value) => value + 1);
			shouldContinue = Object.keys(pendingUpdatesRef.current).length > 0;
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			setSaveError(`No se pudo guardar: ${message}`);
		} finally {
			saveInFlightRef.current = false;
			setIsSaving(false);
			if (shouldContinue) {
				void persistPendingUpdates();
			}
		}
	};

	useEffect(() => {
		if (saveTimerRef.current) {
			clearTimeout(saveTimerRef.current);
		}
		if (Object.keys(pendingUpdates).length === 0) {
			return;
		}
		saveTimerRef.current = setTimeout(() => {
			void persistPendingUpdates();
		}, 700);

		return () => {
			if (saveTimerRef.current) {
				clearTimeout(saveTimerRef.current);
				saveTimerRef.current = null;
			}
		};
	}, [pendingUpdates, saveTick, form.assPath]);

	const queueSubtitleSave = (
		dialogueIndex: number,
		text: string,
		wordTokens?: Array<{ text: string; durationCs: number; bg?: string | null }>,
	) => {
		const key = String(dialogueIndex);
		pendingUpdatesRef.current = {
			...pendingUpdatesRef.current,
			[key]: { text, wordTokens },
		};
		setPendingUpdates({ ...pendingUpdatesRef.current });
		setSaveTick((value) => value + 1);
	};

	const applyTimedWordUpdate = (
		subtitle: SubtitleItem,
		nextTimedWords: Array<{ word: string; durationCs: number; bg?: string | null }>,
	) => {
		const normalizedTimedWords = nextTimedWords
			.map((word) => ({
				word: String(word.word || "").trim(),
				durationCs: Math.max(1, Math.round(word.durationCs)),
				bg: word.bg ?? null,
			}))
			.filter((word) => word.word.length > 0);
		const nextText = normalizedTimedWords.map((word) => word.word).join(" ");

		setSubtitles((current) =>
			current.map((item) =>
				item.id === subtitle.id
					? {
						...item,
						text: nextText,
						timedWords: normalizedTimedWords,
						phraseWords: buildPhraseWords(item.start, item.end, nextText, normalizedTimedWords),
					}
					: item,
			),
		);
		queueSubtitleSave(
			subtitle.dialogueIndex,
			nextText,
			normalizedTimedWords.map((word) => ({
				text: word.word,
				durationCs: word.durationCs,
				bg: word.bg ?? null,
			})),
		);
	};

	const handleBadgeWordChange = (subtitle: SubtitleItem, wordIndex: number, value: string) => {
		const currentWords = getEditableTimedWords(subtitle);
		if (wordIndex < 0 || wordIndex >= currentWords.length) {
			return;
		}
		const nextWords = currentWords.map((word, index) =>
			index === wordIndex
				? {
					...word,
					word: value,
				}
				: word,
		);
		applyTimedWordUpdate(subtitle, nextWords);
	};

	const handleBadgeWordDelete = (subtitle: SubtitleItem, wordIndex: number) => {
		const currentWords = getEditableTimedWords(subtitle);
		if (wordIndex < 0 || wordIndex >= currentWords.length) {
			return;
		}
		const nextWords = currentWords.filter((_, index) => index !== wordIndex);
		applyTimedWordUpdate(subtitle, nextWords);
	};

	const handleSplitSubtitleByWordIndex = async (
		subtitle: SubtitleItem,
		splitWordIndex: number,
	) => {
		const assPath = form.assPath.trim();
		if (!assPath) {
			return;
		}
		if (subtitle.timedWords.length < 2) {
			setSaveError("Esta linea no tiene suficientes palabras con timing para dividir.");
			return;
		}

		if (splitWordIndex <= 0) {
			setSaveError("No se pudo calcular un punto de corte valido.");
			return;
		}

		await persistPendingUpdates();
		try {
			const result = await window.electronAPI.splitAssSubtitleAtWord(
				assPath,
				subtitle.dialogueIndex,
				splitWordIndex,
			);
			if (result.backupPath) {
				setBackupInfo(`Backup creado: ${result.backupPath}`);
			}
			if (!result.splitApplied) {
				setSaveError("No se pudo dividir la linea con los datos actuales.");
				return;
			}

			pendingUpdatesRef.current = {};
			setPendingUpdates({});
			setSaveError("");
			setReloadTick((value) => value + 1);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			setSaveError(`No se pudo dividir la linea: ${message}`);
		}
	};

	const selectSubtitle = (subtitle: SubtitleItem) => {
		setSelectedSubtitleId(subtitle.id);
		const video = videoRef.current;
		if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
			return;
		}
		const nextTime = Math.max(0, Math.min(video.duration, subtitle.start));
		video.currentTime = nextTime;
		setCurrentTime(nextTime);
	};

	useEffect(() => {
		const video = videoRef.current;
		if (!video) {
			return;
		}

		const updateScale = () => {
			setPreviewScale(calculatePreviewScale(video));
		};

		updateScale();
		const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScale) : null;
		observer?.observe(video);
		window.addEventListener("resize", updateScale);

		return () => {
			observer?.disconnect();
			window.removeEventListener("resize", updateScale);
		};
	}, [hasVideo]);

	useEffect(() => {
		const video = videoRef.current;
		previewTokenRef.current += 1;
		const token = previewTokenRef.current;

		if (!video) {
			return;
		}

		const cleanPath = form.videoPath.trim();
		if (!cleanPath) {
			video.removeAttribute("src");
			video.load();
			setCurrentTime(0);
			setDuration(0);
			setPreviewScale(1);
			setAspectRatio("16 / 9");
			setPreviewHint("Selecciona un video para previsualizar.");
			return;
		}

		setPreviewHint("Cargando video...");
		video.src = filePathToUrl(cleanPath);
		video.load();

		const fail = () => {
			if (token !== previewTokenRef.current) {
				return;
			}
			video.removeAttribute("src");
			video.load();
			setCurrentTime(0);
			setDuration(0);
			setPreviewScale(1);
			setAspectRatio("16 / 9");
			setPreviewHint("No se pudo cargar la vista previa de ese archivo.");
		};

		video.onloadedmetadata = () => {
			if (token !== previewTokenRef.current) {
				return;
			}
			if (
				!Number.isFinite(video.duration) ||
				video.duration <= 0 ||
				!video.videoWidth ||
				!video.videoHeight
			) {
				fail();
				return;
			}

			setAspectRatio(`${video.videoWidth} / ${video.videoHeight}`);
			setPreviewScale(calculatePreviewScale(video));
			video.currentTime = 0;
			setDuration(video.duration);
			video.pause();
			setPreviewHint("Video cargado. Usa los controles para reproducir.");
		};

		video.onerror = fail;

		return () => {
			video.onloadedmetadata = null;
			video.onerror = null;
		};
	}, [form.videoPath, setAspectRatio, setPreviewHint]);

	const progressPercent = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

	const seekBy = (seconds: number) => {
		const video = videoRef.current;
		if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
			return;
		}
		const nextTime = Math.max(0, Math.min(video.duration, video.currentTime + seconds));
		video.currentTime = nextTime;
		setCurrentTime(nextTime);
	};

	const togglePlayback = () => {
		const video = videoRef.current;
		if (!video) {
			return;
		}
		if (video.paused) {
			void video.play().catch(() => {});
			return;
		}
		video.pause();
	};

	return (
		<section className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-900 text-slate-100">
			<main className="flex min-h-0 flex-1 overflow-hidden">
				<section className="flex min-w-0 flex-1 flex-col bg-slate-950">
					<div className="group relative flex flex-1 items-center justify-center p-6">
						<div
							className="relative aspect-video w-full max-w-5xl overflow-hidden rounded-lg border border-slate-700 bg-black shadow-2xl"
						>
							{hasVideo ? (
								<>
									<video
										ref={videoRef}
										className="absolute inset-0 h-full w-full object-contain bg-gradient-to-b from-slate-800 to-slate-950"
										muted
										playsInline
										preload="metadata"
										onTimeUpdate={(event) =>
											setCurrentTime(event.currentTarget.currentTime || 0)
										}
										onSeeked={(event) =>
											setCurrentTime(event.currentTarget.currentTime || 0)
										}
									/>
									<canvas
										ref={subtitleCanvasRef}
										className="pointer-events-none absolute inset-0 h-full w-full"
									/>
								</>
							) : (
								<div className="absolute inset-0 bg-gradient-to-tr from-slate-950 via-slate-900 to-slate-800" />
							)}

							{(!jassubReady || !form.assPath.trim()) && activeSubtitleText ? (
								<div className="pointer-events-none absolute inset-0 flex pb-[10%]" style={previewStyle.overlay}>
									<span style={previewStyle.subtitle}>{activeSubtitleText}</span>
								</div>
							) : null}

							<div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/80 to-transparent p-4 opacity-0 transition-opacity group-hover:opacity-100">
								<div className="flex items-center gap-3">
									<span className="font-mono text-xs text-slate-300">{formatPlayerTime(currentTime)}</span>
									<div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700">
										<div className="absolute inset-y-0 left-0 rounded-full bg-sky-500/70" style={{ width: `${progressPercent}%` }} />
									</div>
									<span className="font-mono text-xs text-slate-300">{formatPlayerTime(duration)}</span>
								</div>
								<div className="flex items-center justify-between">
									<div className="flex items-center gap-4 text-base">
										<button className="text-white hover:text-sky-400" onClick={() => seekBy(-2)}>
											-2s
										</button>
										<button className="text-white hover:text-sky-400" onClick={togglePlayback}>
											Play/Pause
										</button>
										<button className="text-white hover:text-sky-400" onClick={() => seekBy(2)}>
											+2s
										</button>
									</div>
									<button className="font-mono text-sm text-white hover:text-sky-400">
										{hasVideo ? `${Math.round(progressPercent)}%` : "--"}
									</button>
								</div>
							</div>
						</div>
					</div>
					<div className="px-6 pb-4 text-sm text-slate-400">{previewHint}</div>
				</section>

				<aside className="w-80 shrink-0 overflow-hidden border-l border-slate-700">
					<AssFormatSection state={form} systemFonts={systemFonts} setField={setField} />
				</aside>
			</main>
			<footer className="flex h-64 shrink-0 flex-col overflow-hidden border-t border-slate-700 bg-slate-800">
				<div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-slate-900/30 px-4 py-2">
					<div className="flex min-w-0 items-center gap-3">
						<span className="text-xs font-bold uppercase tracking-wider text-slate-500">
							Subtitle Timeline Events
						</span>
						<span className="truncate text-sm text-slate-400">
							{running ? "Procesando..." : status || subtitleStatus}
						</span>
					</div>
					<span className="shrink-0 text-xs text-slate-500">{subtitles.length} items</span>
				</div>
				<div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden p-4 custom-scrollbar">
					{subtitles.length === 0 ? (
						<div className="flex h-full items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-sm text-slate-400">
							{subtitleStatus}
						</div>
					) : (
						<div className="flex h-full gap-3">
							{subtitles.map((subtitle, index) => {
								const isActive = activeSubtitleIndex === index;
								const isSelected = selectedSubtitleIndex === index;
								const isMatched = matchedSubtitleIds.has(subtitle.id);
								const editableWords = getEditableTimedWords(subtitle);
								const words = subtitle.phraseWords.length > 0
									? subtitle.phraseWords
									: subtitle.text.split(/\s+/).filter(Boolean).map((word) => ({
										word,
										start: subtitle.start,
										end: subtitle.end,
										bg: null,
									}));
								return (
									<div
										key={subtitle.id}
										ref={(element) => {
											itemRefs.current[index] = element;
										}}
										onClick={() => selectSubtitle(subtitle)}
										className={`flex h-full min-w-[220px] flex-col justify-between rounded-lg border p-3 transition-colors ${
											isSelected
												? "min-w-[360px] cursor-text border-sky-500/60 bg-slate-800"
												: isMatched
													? "cursor-pointer border-amber-400/70 bg-amber-500/10 hover:border-amber-300"
												: isActive
													? "cursor-pointer border-emerald-500/50 bg-slate-800/90 hover:border-sky-500/40"
													: "cursor-pointer border-slate-700 bg-slate-900 hover:border-sky-500/40"
										}`}
									>
										{isSelected ? (
											<div className="flex h-full flex-col gap-2">
												<div className="flex flex-wrap gap-2 flex-row">
													{editableWords.map((word, wordIndex) => (
														<span
															key={`${subtitle.id}-${wordIndex}`}
															className="group inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-600/50 bg-slate-900/80 px-2 py-1 align-middle transition-colors focus-within:border-sky-500/60 focus-within:bg-sky-600/20 focus-within:shadow-lg focus-within:shadow-sky-700/10"
															onClick={(event) => event.stopPropagation()}
														>
															<input
																className="w-auto min-w-0 bg-transparent text-sm text-white outline-none"
																size={Math.max(1, word.word.length)}
																value={word.word}
																onChange={(event) => handleBadgeWordChange(subtitle, wordIndex, event.target.value)}
															/>
															<button
																type="button"
																className="hidden rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-700 hover:text-white group-focus-within:inline-flex"
																aria-label="Eliminar palabra"
																onClick={() => handleBadgeWordDelete(subtitle, wordIndex)}
															>
																<X className="h-3.5 w-3.5" />
															</button>
														</span>
													))}
													{editableWords.length === 0 ? (
														<p className="text-sm text-slate-500">
															No quedan palabras en este segmento.
														</p>
													) : null}
												</div>
												<div className="mt-auto space-y-2">
													<div className="flex items-center justify-between font-mono text-xs text-sky-300/80">
														<span>Word Start: {formatTimelineTime(subtitle.start)}</span>
														<span>Word End: {formatTimelineTime(subtitle.end)}</span>
													</div>
													<div className="h-1 w-full overflow-hidden rounded-full bg-slate-700">
														<div className="h-full bg-sky-500" style={{ width: `${Math.min(100, progressPercent)}%` }} />
													</div>
													<div className="flex justify-between border-t border-sky-500/20 pt-1 font-mono text-xs text-sky-400">
														<span>{formatTimelineTime(subtitle.phraseStart)}</span>
														<span>{formatTimelineTime(subtitle.phraseEnd)}</span>
													</div>
													<p className="text-xs text-slate-400">
														Los cambios se guardan en el archivo ASS y se crea un backup `.bak` la primera vez.
													</p>
												</div>
											</div>
										) : (
											<>
												<p className="max-h-16 overflow-hidden text-sm text-slate-300">
													{subtitle.text ? renderHighlightedText(subtitle.text, searchQuery) : "Sin texto"}
												</p>
												<div className="mt-2 flex justify-between border-t border-slate-700/50 pt-2 font-mono text-xs text-slate-500">
													<span>{subtitle.startLabel}</span>
													<span>{subtitle.endLabel}</span>
												</div>
											</>
										)}
									</div>
								);
							})}
						</div>
					)}
				</div>
				{isSaving ? <p className="px-4 pb-1 text-sm text-slate-400">Guardando cambios...</p> : null}
				{saveError ? <p className="px-4 pb-1 text-sm text-red-400">{saveError}</p> : null}
				{backupInfo ? <p className="px-4 pb-2 text-sm text-emerald-400">{backupInfo}</p> : null}
				{logs.length > 0 ? (
					<div className="shrink-0 border-t border-slate-700 bg-slate-950/70 px-4 py-2">
						<div className="mb-1 flex items-center justify-between gap-3">
							<p className="text-xs font-bold uppercase tracking-wider text-slate-500">Proceso</p>
							<button
								type="button"
								className="text-xs font-medium uppercase tracking-wider text-sky-400 transition-colors hover:text-sky-300"
								onClick={() => setLogsCollapsed((current) => !current)}
							>
								{logsCollapsed ? "Mostrar logs" : "Ocultar logs"}
							</button>
						</div>
						{logsCollapsed ? null : (
							<pre className="h-16 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-300">
								{logs.slice(-8).join("\n")}
							</pre>
						)}
					</div>
				) : null}
			</footer>
		</section>
	);
}
