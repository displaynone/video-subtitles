import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AppHeader } from "./components/AppHeader";
import { FloatingAlerts } from "./components/FloatingAlerts";
import { PreviewSection } from "./components/PreviewSection";
import { useAppStore } from "./store/appStore";

function App() {
	const loadSystemFonts = useAppStore((state) => state.loadSystemFonts);
	const stopLogSubscription = useAppStore((state) => state.stopLogSubscription);

	useEffect(() => {
		void loadSystemFonts();
	}, [loadSystemFonts]);

	useEffect(() => {
		return () => {
			stopLogSubscription();
		};
	}, [stopLogSubscription]);

	return (
		<div className="relative flex h-screen flex-col overflow-hidden bg-slate-900 text-slate-100">
			<AppHeader />
			<FloatingAlerts />
			<PreviewSection />
		</div>
	);
}

const mount = document.getElementById("root");
if (!mount) {
	throw new Error("No se encontro #root en index.html");
}

createRoot(mount).render(<App />);
