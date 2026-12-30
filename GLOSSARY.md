# Badgebase

Badgebase lets a product's website show launch platform badges that can be added or removed without rebuilding the website.

## Language

**Launch Platform**:
A third-party directory where a product is launched, and which asks for its **Badge** on the product's website in return for a link.
_Avoid_: Platform (ambiguous with hosting), directory

**Site**:
A product website registered with Badgebase, which owns one ordered set of **Badges**.
_Avoid_: Project, account, tenant

**Owner**:
Whoever holds a **Site**'s **Write Key**, whether a person or an agent.
_Avoid_: User, author, customer

**Write Key**:
The secret that grants full control over one **Site**.
_Avoid_: Token, password, API key

**Snippet**:
The embed markup a **Launch Platform** hands out, as pasted by an **Owner**.
_Avoid_: Badge link, embed code

**Badge**:
A linked image, or linked text where that is what the **Launch Platform** hands out, crediting it; derived from a **Snippet** and shown on a **Site**.
_Avoid_: Patch, batch, widget

**Placeholder**:
The spot in a **Site**'s page, added once, where its **Badges** appear.
_Avoid_: Container, slot

**Fragment**:
The ready-to-display markup of all of a **Site**'s **Badges**.
_Avoid_: Widget, embed

**Include**:
A way of putting the **Fragment** into the **Placeholder**: an Edge Include, a Server Include or a Script Include.
_Avoid_: Integration, install method

**Preset**:
A named look, chosen by the **Owner**, that applies to every **Badge** on a **Site**.
_Avoid_: Theme (ambiguous with a badge image's light or dark variant), style
