# Badges are included in raw HTML, not injected by script

Launch Platforms check that their Badge is on the Site, and we don't know which checkers run JavaScript. We therefore serve one HTML Fragment that is put into the page before it reaches the visitor, by an Edge Include or a Server Include. The usual one-line script tag exists only as a fallback for static hosts with no edge layer, and carries a warning that some Launch Platforms may not see the Badges.
