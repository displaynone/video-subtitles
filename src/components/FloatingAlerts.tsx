import { X } from "lucide-react";
import { useAppStore } from "../store/appStore";

function toneToAlertClass(tone: "info" | "success" | "warning" | "error") {
	switch (tone) {
		case "success":
			return "alert-success";
		case "warning":
			return "alert-warning";
		case "error":
			return "alert-error";
		default:
			return "alert-info";
	}
}

export function FloatingAlerts() {
	const alerts = useAppStore((state) => state.alerts);
	const dismissAlert = useAppStore((state) => state.dismissAlert);

	if (alerts.length === 0) {
		return null;
	}

	return (
		<div className="pointer-events-none absolute left-1/2 top-6 z-30 flex w-full max-w-[500px] -translate-x-1/2 flex-col gap-3 px-4">
			{alerts.map((alert) => (
				<div
					key={alert.id}
					className={`alert ${toneToAlertClass(alert.tone)} floating-alert-enter pointer-events-auto relative items-start gap-3 px-5 pr-16 text-lg shadow-lg`}
					role="alert"
				>
					<div className="min-w-0 flex-1">
						<h4 className="text-xl font-semibold leading-tight">{alert.title}</h4>
						<p className="break-all text-base leading-snug">{alert.message}</p>
					</div>
					<button
						type="button"
						className="btn btn-ghost btn-sm absolute right-3 top-3 h-9 min-h-9 w-9 p-0"
						aria-label="Cerrar alerta"
						onClick={() => dismissAlert(alert.id)}
					>
						<X className="h-4.5 w-4.5" />
					</button>
				</div>
			))}
		</div>
	);
}
