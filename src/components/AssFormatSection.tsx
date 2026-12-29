import type { FormState, SetField } from "./formState";

type AssFormatSectionProps = {
	state: FormState;
	systemFonts: string[];
	setField: SetField;
};

function SectionLabel({ children }: { children: string }) {
	return (
		<label className="text-sm font-semibold uppercase tracking-wider text-slate-500">
			{children}
		</label>
	);
}

function ColorRow({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<div className="flex items-center justify-between">
			<span className="text-sm text-slate-300">{label}</span>
			<div className="flex items-center gap-2">
				<span className="font-mono text-xs uppercase text-slate-500">{value}</span>
				<input
					className="h-5 w-5 cursor-pointer rounded border border-slate-600 bg-transparent p-0"
					type="color"
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			</div>
		</div>
	);
}

function SliderRow({
	label,
	value,
	min,
	max,
	step,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	onChange: (value: number) => void;
}) {
	return (
		<div className="space-y-1">
			<div className="flex justify-between text-xs text-slate-400">
				<span>{label}</span>
				<span>{value.toFixed(1)}px</span>
			</div>
			<input
				className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-900 accent-sky-500"
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				onChange={(event) => onChange(Number(event.target.value) || 0)}
			/>
		</div>
	);
}

function StyleToggle({
	label,
	active,
	onClick,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			className={`flex-1 rounded py-2 text-sm font-bold transition-colors ${
				active
					? "border border-sky-500/40 bg-slate-800 text-sky-400"
					: "bg-slate-700 text-slate-200 hover:bg-slate-600"
			}`}
			onClick={onClick}
		>
			{label}
		</button>
	);
}

export function AssFormatSection({ state, systemFonts, setField }: AssFormatSectionProps) {
	return (
		<div className="flex h-full flex-col overflow-y-auto bg-slate-800 custom-scrollbar">
			<div className="flex items-center justify-between border-b border-slate-700 p-4">
				<h3 className="text-base font-bold text-slate-200">ASS Style Editor</h3>
				<span className="rounded bg-slate-700 px-2 py-1 font-mono text-xs text-slate-400">V4+ Styles</span>
			</div>

			<div className="space-y-6 p-4">
				<div className="space-y-3">
					<SectionLabel>Font & Size</SectionLabel>
					<div className="grid grid-cols-4 gap-2">
						<select
							className="col-span-3 h-10 rounded border border-slate-700 bg-slate-900 px-3 text-base text-slate-200 outline-none focus:border-sky-500"
							value={state.fontFamily}
							onChange={(event) => setField("fontFamily", event.target.value)}
						>
							<option value="Roboto">Roboto</option>
							{systemFonts.map((font) => (
								<option key={font} value={font}>
									{font}
								</option>
							))}
						</select>
						<input
							className="h-10 rounded border border-slate-700 bg-slate-900 px-3 text-center text-base text-slate-200 outline-none focus:border-sky-500"
							type="number"
							min={8}
							value={state.fontSize}
							onChange={(event) => setField("fontSize", Number(event.target.value) || 0)}
						/>
					</div>
					<div className="flex gap-1">
						<StyleToggle label="B" active={state.bold} onClick={() => setField("bold", !state.bold)} />
						<StyleToggle label="I" active={state.italic} onClick={() => setField("italic", !state.italic)} />
						<StyleToggle label="U" active={state.underline} onClick={() => setField("underline", !state.underline)} />
						<StyleToggle
							label="S"
							active={state.strikeOut}
							onClick={() => setField("strikeOut", !state.strikeOut)}
						/>
					</div>
				</div>

				<div className="space-y-3">
					<SectionLabel>Colors & Effects</SectionLabel>
					<div className="space-y-2">
						<ColorRow label="Primary Color" value={state.primaryColor} onChange={(value) => setField("primaryColor", value)} />
						<ColorRow
							label="Secondary (Karaoke)"
							value={state.secondaryColor}
							onChange={(value) => setField("secondaryColor", value)}
						/>
						<ColorRow label="Outline Color" value={state.outlineColor} onChange={(value) => setField("outlineColor", value)} />
						<ColorRow label="Shadow Color" value={state.backColor} onChange={(value) => setField("backColor", value)} />
					</div>
				</div>

				<div className="space-y-4">
					<SliderRow
						label="Outline Thickness"
						value={state.outline}
						min={0}
						max={12}
						step={0.5}
						onChange={(value) => setField("outline", value)}
					/>
					<SliderRow
						label="Shadow Depth"
						value={state.shadow}
						min={0}
						max={12}
						step={0.5}
						onChange={(value) => setField("shadow", value)}
					/>
				</div>

				<div className="space-y-3">
					<SectionLabel>Vertical Alignment</SectionLabel>
					<div className="flex gap-2">
						<button
							type="button"
							className={`flex-1 rounded py-2.5 text-sm font-medium transition-colors ${
								state.alignment === 8
									? "border border-sky-500/40 bg-slate-800 text-sky-400"
									: "bg-slate-700 text-slate-200 hover:bg-slate-600"
							}`}
							onClick={() => setField("alignment", 8)}
						>
							Top
						</button>
						<button
							type="button"
							className={`flex-1 rounded py-2.5 text-sm font-medium transition-colors ${
								state.alignment === 2
									? "border border-sky-500/40 bg-slate-800 text-sky-400"
									: "bg-slate-700 text-slate-200 hover:bg-slate-600"
							}`}
							onClick={() => setField("alignment", 2)}
						>
							Bottom
						</button>
					</div>
					<div className="space-y-1 pt-2">
						<div className="flex justify-between text-xs text-slate-400">
							<span>Relative Position Offset</span>
							<span>{state.marginV}px</span>
						</div>
						<input
							className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-900 accent-sky-500"
							type="range"
							min={0}
							max={100}
							value={state.marginV}
							onChange={(event) => setField("marginV", Number(event.target.value) || 0)}
						/>
					</div>
				</div>
			</div>
		</div>
	);
}
