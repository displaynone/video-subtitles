import type { FormState, SetField } from "./formState";

type InputsSectionProps = {
	state: FormState;
	setField: SetField;
	onPickVideo: () => Promise<void>;
	onPickOutputDir: () => Promise<void>;
	onPickAss: () => Promise<void>;
};

function PathPicker({
	label,
	value,
	placeholder,
	onChange,
	onPick,
}: {
	label: string;
	value: string;
	placeholder: string;
	onChange: (value: string) => void;
	onPick: () => Promise<void>;
}) {
	return (
		<fieldset className="fieldset">
			<legend className="fieldset-legend">{label}</legend>
			<div className="join w-full">
				<input
					className="input join-item w-full"
					value={value}
					onChange={(e) => onChange(e.target.value)}
					type="text"
					placeholder={placeholder}
				/>
				<button
					className="btn btn-primary join-item"
					onClick={() => {
						void onPick();
					}}
				>
					Buscar
				</button>
			</div>
		</fieldset>
	);
}

export function InputsSection({
	state,
	setField,
	onPickVideo,
	onPickOutputDir,
	onPickAss,
}: InputsSectionProps) {
	return (
		<div className="flex flex-col">
			<div className="grid gap-2 grid-cols-2">
				<PathPicker
					label="Video"
					value={state.videoPath}
					placeholder="/ruta/video.mp4"
					onChange={(value) => setField("videoPath", value)}
					onPick={onPickVideo}
				/>

				<PathPicker
					label="Salida"
					value={state.outputDir}
					placeholder="/ruta/de/salida"
					onChange={(value) => setField("outputDir", value)}
					onPick={onPickOutputDir}
				/>

				<PathPicker
					label="ASS existente (opcional)"
					value={state.assPath}
					placeholder="/ruta/subtitulos.ass"
					onChange={(value) => setField("assPath", value)}
					onPick={onPickAss}
				/>
			</div>
			<div className="flex flex-col gap-2">
				<div
					tabIndex={0}
					className="collapse collapse-arrow bg-base-100 border-0"
				>
					<div className="collapse-title font-semibold after:inset-s-5 after:end-auto pe-4 ps-12">
						Whisper options
					</div>
					<div className="collapse-content grid grid-cols-2 gap-2">
						<fieldset className="fieldset">
							<legend className="fieldset-legend">Binario Whisper</legend>
							<input
								className="input w-full"
								value={state.whisperBin}
								onChange={(e) => setField("whisperBin", e.target.value)}
								type="text"
							/>
						</fieldset>
						<fieldset className="fieldset">
							<legend className="fieldset-legend">Modelo Whisper</legend>
							<select
								className="select w-full"
								value={state.whisperModel}
								onChange={(e) => setField("whisperModel", e.target.value)}
							>
								<option value="tiny">tiny</option>
								<option value="base">base</option>
								<option value="small">small</option>
								<option value="medium">medium</option>
								<option value="large">large</option>
							</select>
						</fieldset>
						<fieldset className="fieldset">
							<legend className="fieldset-legend">Idioma</legend>
							<input
								className="input w-full"
								value={state.language}
								onChange={(e) => setField("language", e.target.value)}
								type="text"
								placeholder="es"
							/>
						</fieldset>
						<fieldset className="fieldset">
							<legend className="fieldset-legend ">
								Carpeta modelos Whisper
							</legend>
							<input
								className="input  w-full"
								value={state.whisperModelDir}
								onChange={(e) => setField("whisperModelDir", e.target.value)}
								type="text"
								placeholder="/ruta/a/modelos/whisper"
							/>
						</fieldset>
					</div>
				</div>
				<div
					tabIndex={1}
					className="collapse collapse-arrow bg-base-100 border-0"
				>
					<div className="collapse-title font-semibold after:inset-s-5 after:end-auto pe-4 ps-12">
						FFmpeg options
					</div>
					<div className="collapse-content ">
						<fieldset className="fieldset">
							<legend className="fieldset-legend ">Binario ffmpeg</legend>
							<input
								className="input w-full"
								value={state.ffmpegBin}
								onChange={(e) => setField("ffmpegBin", e.target.value)}
								type="text"
							/>
						</fieldset>
					</div>
				</div>
			</div>
		</div>
	);
}
