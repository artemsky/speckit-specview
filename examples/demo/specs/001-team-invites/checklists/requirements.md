# Requirements Quality Checklist: Team Invites

**Purpose**: Validate that the requirements are complete and clear before planning
**Created**: 2026-03-03

## Requirement Completeness

- [x] CHK001 Are the roles that may send invites named explicitly? [Completeness, Spec §FR-001]
- [x] CHK002 Is the invite lifetime stated with a unit and a starting point? [Clarity, Spec §FR-003]
- [ ] CHK003 Is the retention period of the invite audit trail defined? [Gap, Spec §FR-010]
- [ ] CHK004 Is "notify quickly" quantified with a time bound? [Clarity, Spec §FR-009]

## Scenario Coverage

- [x] CHK005 Is the case of an email that already has an account covered? [Coverage, Spec §FR-008]
- [ ] CHK006 Is the behaviour defined when the mail service is unavailable at send time? [Gap, Exception Flow]
- [ ] CHK007 Are concurrent accepts of the same link addressed? [Coverage, Edge Case]

## Notes

- Items marked incomplete need a spec update before the plan command.
