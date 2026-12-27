import Foundation

/// Messages created here are translated in the app's string catalog, which is the main bundle at run time.
func localized(_ key: String) -> String { NSLocalizedString(key, comment: "") }
