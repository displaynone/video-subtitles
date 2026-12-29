import { Captions, FolderOpen, Video } from "lucide-react";
import { useMemo } from "react";
import { useAppStore } from "../store/appStore";

function getBaseName(path: string) {
	const normalized = path.replace(/\\/g, "/");
	const parts = normalized.split("/").filter(Boolean);
	return parts.length > 0 ? parts[parts.length - 1] : "";
}

function ProjectFileItem({ label, value }: { label: string; value: string }) {
	const hasValue = value.trim().length > 0;
	return (
		<span className="flex items-center gap-1.5 text-sm text-slate-300">
			<span className={`inline-block h-2 w-2 rounded-full ${hasValue ? "bg-sky-400" : "bg-slate-600"}`} />
			{label}: {hasValue ? getBaseName(value) : "No cargado"}
		</span>
	);
}

export function AppHeader() {
	const form = useAppStore((state) => state.form);
	const searchQuery = useAppStore((state) => state.searchQuery);
	const running = useAppStore((state) => state.running);
	const runPipeline = useAppStore((state) => state.runPipeline);
	const generateKaraokeAss = useAppStore((state) => state.generateKaraokeAss);
	const pickVideo = useAppStore((state) => state.pickVideo);
	const pickAss = useAppStore((state) => state.pickAss);
	const pickOutputDir = useAppStore((state) => state.pickOutputDir);
	const setSearchQuery = useAppStore((state) => state.setSearchQuery);

	const statusText = useMemo(() => {
		if (running) {
			return "Procesando";
		}
		return "Listo";
	}, [running]);

	return (
		<header className="shrink-0 border-b border-slate-700 bg-slate-800 text-slate-100">
			<div className="flex items-center justify-between gap-4 border-b border-slate-700 px-6 py-3">
				<div className="flex items-center gap-3 text-sky-400">
					<img
						alt="SubEmbedder"
						className="h-10 w-10"
						src="./logo.svg"
					/>
					<div className="flex flex-col">
						<h1 className="text-xl font-bold tracking-tight text-slate-100">SubEmbedder</h1>
						<span className="text-xs font-medium uppercase tracking-[0.24em] text-sky-400">
							SubEmbedder
						</span>
					</div>
				</div>

				<div className="flex items-center gap-3">
					<div className="flex w-72 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2">
						<span className="text-sm text-slate-500">Search</span>
						<input
							className="w-full border-none bg-transparent p-0 text-base text-slate-200 outline-none placeholder:text-slate-600"
							placeholder="Search events..."
							value={searchQuery}
							onChange={(event) => setSearchQuery(event.target.value)}
							type="text"
						/>
					</div>
					<button
						className="rounded-lg bg-sky-600 px-4 py-2 text-base font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
						disabled={running}
						onClick={() => {
							void runPipeline();
						}}
					>
						Export
					</button>
					<button
						className="rounded-lg border border-slate-700 px-4 py-2 text-base text-slate-300 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
						disabled={running}
						onClick={() => {
							void generateKaraokeAss();
						}}
						title="Generar subtitulos karaoke"
					>
						Generate Subtitles
					</button>
				</div>
			</div>

			<div className="flex items-center px-6 py-3">
				<div className="flex items-center gap-3">
					<button
						className="inline-flex items-center gap-2 rounded border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
						onClick={() => {
							void pickVideo();
						}}
					>
						<Video className="h-4 w-4" />
						Load Video
					</button>
					<button
						className="inline-flex items-center gap-2 rounded border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
						onClick={() => {
							void pickAss();
						}}
					>
						<Captions className="h-4 w-4" />
						Load Subtitles
					</button>
					<button
						className="inline-flex items-center gap-2 rounded border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
						onClick={() => {
							void pickOutputDir();
						}}
					>
						<FolderOpen className="h-4 w-4" />
						Output Dir
					</button>
				</div>

				<div className="ml-6 flex items-center gap-4 border-l border-slate-700 pl-6">
					<div className="flex flex-col">
						<span className="text-xs font-bold uppercase text-slate-500">Project Files</span>
						<div className="flex items-center gap-4">
							<ProjectFileItem label="Video" value={form.videoPath} />
							<ProjectFileItem label="ASS" value={form.assPath} />
							<ProjectFileItem label="Status" value={statusText} />
						</div>
					</div>
				</div>
			</div>
		</header>
	);
}
