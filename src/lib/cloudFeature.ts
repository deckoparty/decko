// Vite injects this build constant from the same exact pinned deployment
// origin used by the native app. No runtime settings or local Pro overrides.
declare const __DECKO_CLOUD_READY__: boolean;

export const cloudFeatureEnabled = () =>
	typeof __DECKO_CLOUD_READY__ !== "undefined" && __DECKO_CLOUD_READY__ === true;
