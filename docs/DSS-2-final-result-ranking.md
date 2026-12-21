# Final Result ranking colors

The Summary Final Result uses colors only when the stored format supplies an ordered ranking with reliable official rank groups. Green marks the leading group, red the last group, and blue the remaining rows. A complete tie is entirely blue. The rank and group are also available on each row to assistive technology. Interpretation and Key Findings carry the explanation.

| Stored format | Treatment |
| --- | --- |
| VIKOR with version 1 `vikorRanking` | Uses the validated native ranks and group evidence, including ties. The Lab preview uses the same rows after its signed calculation is confirmed. |
| Numeric TOPSIS with issue input contract version 2 and version 1 `numericEvidence` | Uses the native competition ranks after checking the stored order, scores and ranks against the result. The native TOPSIS tolerance defines its groups. |
| Unversioned numeric TOPSIS evidence | Decorates only when every native score is separated beyond the TOPSIS tie tolerance and the stored order, scores and ordinal ranks agree. Both adapters then establish the same distinct ranks. |
| Legacy or unversioned TOPSIS with ties or close scores | Retains the existing presentation. The legacy adapter assigns ordinal positions even for equal scores, so those positions do not establish tie groups. |
| Historical or incomplete VIKOR and TOPSIS | Retains the existing presentation when the required evidence is absent or uncertain. Invalid versioned VIKOR evidence continues to show the existing unavailable state. |
| ARAS, EDAS, MARCOS, WASPAS, PROMETHEE VI, fuzzy TOPSIS, 2-tuple TOPSIS and 2-tuple | Their result adapters assign ordinal positions. Those positions alone cannot establish official ties. |
| Borda and Herrera–Viedma CRP | The adapters also assign ordinal positions. A consensus result or a displayed order alone does not establish the required official tie groups. |
| Classification, unordered consensus and criteria-weighting outputs | No ranking decoration is inferred from classifications, membership or criterion weights. |

Stored scores and ranks are unchanged. Display rounding never establishes a tie.
