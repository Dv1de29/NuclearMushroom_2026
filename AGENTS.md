# Hackathon Task Context — Secure Task Management App (Code Quest 2026)

## Overview & Primary Focus
- **Application Type:** A Jira-like task management application consisting of a **server (minimal API)** and a **mobile client (Android or iOS)**.
- **Primary Focus:** **Security over complex application logic.** Core security requirements (End-to-End Encryption, data security in transit and at rest, secure communication protocols, and client/server auditing) carry major evaluation weight alongside functional task delegation and presentation.
- **Note:** Criteria and scoring are subject to final validation by organizers.

---

## Functional & Security Requirements (Evaluation Criteria — 100 Points Total)

| # | Requirement | Points |
| :-: | :--- | :-: |
| 1 | **Server & Mobile Client:** Implement server component (minimal API) and mobile client (Android or iOS) with an intuitive UI. | 5 |
| 2 | **Core Endpoints:** Create endpoints for user registration, authentication, and task management. | 4 |
| 3 | **Secure Client-Server Communication:** Establish efficient client-server communication using appropriate and secure communication protocols. | 5 |
| 4 | **User Auth:** Implement user authentication and registration within the application. | 5 |
| 5 | **Data Security (In Transit & At Rest):** Implement mechanisms to secure transmitted and stored application data, ensuring **confidentiality, integrity, authenticity, and availability**. | 6 |
| 6 | **Groups & Task Creation:** Support creating user groups and creating tasks with **title, description, and deadline**. | 5 |
| 7 | **Task Allocation & Delegation:** Allow assigning tasks to another user or user group (subject to strict delegation rules below). | 5 |
| 8 | **Task Flow UI Visualization:** Visually display the task delegation flow in the UI (e.g., User X assigns a task to Y, who assigns it to Z and T). Tasks may appear as cards, with the allocation chain displayed intuitively—including graphically—above the card. | 10 |
| 9 | **Completion Notifications:** Inform participants involved in a task when that task is finalized/completed. | 10 |
| 10 | **Logging & Auditing:** Implement an activity logging (auditing) mechanism on **both the local client and the server**. | 5 |
| 11 | **End-to-End Encryption (E2EE):** Implement End-to-End Encryption for task-associated information, guaranteeing **at least 128 bits of security**. | 20 |
| 12 | **Delivery:** Final presentation and source code versioning. | 20 |

---

## Strict Rules & Constraints

### Security Constraints (High Priority)
- **End-to-End Encryption:** Task-related data must be end-to-end encrypted with a minimum security strength of **128 bits** (20 pts).
- **Data Protection:** All transmitted and stored data must maintain confidentiality, integrity, authenticity, and availability (6 pts).
- **Dual-Side Auditing:** Application activities must be logged/audited both **locally** and on the **server** (5 pts).
- **Secure Protocols:** Client-server communication must use appropriate, secure protocols (5 pts).

### Task Delegation Rules
- **Delegation Limit:** A task can be delegated a **maximum of 3 times**.
- **No Re-delegation Loops:** A task **cannot** be delegated to a user who has already received it.
- **Branching Support:** Delegation flow visualization must account for branching (e.g., X → Y → Z and T) and render the chain graphically/intuitively above the task card.
- **Completion Notification:** All participants involved in carrying out a task must be notified upon its completion.

### Platform & Deliverable Constraints
- **Client:** Must be a mobile app (Android or iOS).
- **Server:** Minimal API.
- **Versioning:** Source code must be properly versioned and presented at the end.

---

## Additional Handwritten Notes (Organizer/Participant Additions)
- **Local Database:** Noted as a requirement (`BAZĂ DE DATE LOCALĂ`).
- **Bonus:** Encrypting the local database (`+ BONUS: CRIPTAT[Ă]` — partially cut off in source image).
- **Containerization Note:** Partially cut-off note beneath "Local Database" appears to state that a Docker container is allowed (`SE POATE CONTAINER DOCKER`).