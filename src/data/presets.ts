import type { SanitizedCandidate } from "@/lib/engine/types";

export interface DepositionPreset {
  id: string;
  title: string;
  subtitle: string;
  witnessName: string;
  transcript1Label: string;
  transcript2Label: string;
  transcript1: string;
  transcript2: string;
  /**
   * Used ONLY for:
   * 1) `npm run eval` deterministic regression testing
   * 2) Explicitly-labeled offline sample preview when no LLM API key is configured.
   * All live analyses run through the LLM provider -> Zod firewall -> deterministic engine.
   */
  sampleCandidates: SanitizedCandidate[];
}

export const MARCUS_WEBB_TRANSCRIPT_1 = `Deposition of Marcus Webb — March 14, 2023

Q: Where were you on the evening of November 3rd?
A: I was at home all evening. I ordered pizza around 7pm and watched TV.

Q: Did you speak to anyone that night?
A: No, I was alone. My wife was visiting her sister in Portland.

Q: What time did you go to sleep?
A: Around 10, maybe 10:30. I had work the next morning.

Q: Have you ever been to the Hargrove Street warehouse?
A: No, never. I don't even know where that is.

Q: Do you own a grey Honda Civic?
A: I did at the time, yes. I sold it in January.

Q: Had you met Daniel Cho before November 3rd?
A: No. I'd never heard of him before this whole thing started.`;

export const MARCUS_WEBB_TRANSCRIPT_2 = `Deposition of Marcus Webb — September 9, 2023

Q: Walk me through the evening of November 3rd again.
A: I was home. I think I went out briefly to get some groceries, maybe around 7:30, but came right back.

Q: You mentioned last time you ordered pizza. Now you're saying groceries?
A: I might have done both. I don't remember exactly, it was almost a year ago.

Q: Did anyone see you that evening?
A: My neighbor, Tom, might have seen me. We waved or something in the parking lot.

Q: What time did you go to sleep?
A: It was late. Midnight maybe. I had trouble sleeping.

Q: Had you ever visited the Hargrove Street area?
A: I mean, I've driven through that part of town. I didn't say I'd never been in that general area.

Q: And Daniel Cho — did you know him?
A: I knew of him. We had mutual friends. I don't think I'd met him face to face.`;

export const ELENA_VASQUEZ_TRANSCRIPT_1 = `Deposition of Elena Vasquez — January 12, 2024

Q: What time did you arrive at the Midtown office on October 14th?
A: Around 8:00 AM. I had an early client call.

Q: Approximately how much was the consulting invoice from Apex Holdings?
A: Around $50,000, roughly in that ballpark.

Q: Did you sign the October 14th fee addendum?
A: No, I never signed that addendum. I had not even seen it.

Q: What time did the wire confirmation email arrive?
A: At 8:00 AM sharp, right as I logged in.

Q: Did you have signing authority on the Cayman escrow account?
A: No, I had zero access to that account. Only the CFO had credentials.`;

export const ELENA_VASQUEZ_TRANSCRIPT_2 = `Deposition of Elena Vasquez — August 19, 2024

Q: What time did you arrive at the Midtown office on October 14th?
A: 8:05 AM, according to the badge log.

Q: What was the exact amount on the Apex Holdings consulting invoice?
A: It was $48,500.

Q: Regarding the October 14th fee addendum, did you execute it?
A: Yes, I signed the addendum before lunch that day.

Q: What time did the wire confirmation email arrive?
A: It came in at 8:05 PM that evening after the banks closed.

Q: Walk me through how the $120,000 transfer left the Cayman escrow account.
A: I logged into the Cayman portal and initiated the $120,000 wire myself.`;

export const DAVID_PARK_TRANSCRIPT_1 = `Deposition of David Park — May 2, 2023

 1  Q.  Mr. Park, what color was the traffic light at Oak and 4th when you entered the intersection?
 2  A.  The traffic light was green. I remember looking straight up at it.
 3  Q.  Was anyone else riding in your sedan at the time of the collision?
 4  A.  No, I was completely alone in the car.
 5      MR. HALE: Objection to form.
 6  Q.  Roughly how far were you from the crosswalk when you first saw the delivery van?
 7  A.  About 100 feet away, give or take.
 8  Q.  Did you make any phone calls during the drive?
 9  A.  No, my phone was turned off in the glove compartment the entire drive.`;

export const DAVID_PARK_TRANSCRIPT_2 = `Deposition of David Park — November 18, 2023

 1  Q.  Let's return to the intersection at Oak and 4th. What color was the signal?
 2  A.  The traffic light was red, I admit I tried to beat the yellow.
 3  Q.  Who was with you in the sedan when the collision occurred?
 4  A.  My coworker Sam was sitting in the front passenger seat.
 5      (Brief pause in proceedings.)
 6  Q.  How far were you from the crosswalk when you noticed the delivery van?
 7  A.  It was 105 feet according to the diagram.
 8  Q.  How did your office know about the crash two minutes before 911 was dialed?
 9  A.  I called my dispatcher from the driver's seat right as I braked.`;

export const DEPOSITION_PRESETS: DepositionPreset[] = [
  {
    id: "marcus-webb",
    title: "Marcus Webb — Nov 3rd Alibi",
    subtitle: "Default benchmark (6 months apart · Q:/A: format)",
    witnessName: "Marcus Webb",
    transcript1Label: "Deposition 1 — March 14, 2023",
    transcript2Label: "Deposition 2 — September 9, 2023",
    transcript1: MARCUS_WEBB_TRANSCRIPT_1,
    transcript2: MARCUS_WEBB_TRANSCRIPT_2,
    sampleCandidates: [
      {
        id: "mw-1",
        claim1Quote: "I was at home all evening.",
        claim2Quote: "I think I went out briefly to get some groceries, maybe around 7:30, but came right back.",
        turnIndex1: 1,
        turnIndex2: 1,
        topic: "Evening Whereabouts",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness initially testified unconditionally that he stayed home all evening, then later admitted leaving around 7:30 for groceries.",
        inferenceBridge: null,
      },
      {
        id: "mw-2",
        claim1Quote: "No. I'd never heard of him before this whole thing started.",
        claim2Quote: "I knew of him. We had mutual friends.",
        turnIndex1: 6,
        turnIndex2: 6,
        topic: "Prior Awareness of Daniel Cho",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness unconditionally denied ever having heard of Daniel Cho in March, then admitted in September that he knew of him through mutual friends.",
        inferenceBridge: null,
      },
      {
        id: "mw-3",
        claim1Quote: "No, never. I don't even know where that is.",
        claim2Quote: "I mean, I've driven through that part of town. I didn't say I'd never been in that general area.",
        turnIndex1: 4,
        turnIndex2: 5,
        topic: "Hargrove Street Familiarity",
        proposedType: "INFERENTIAL",
        samePredicate: false,
        mutuallyExclusive: false,
        compossible: false,
        explanation:
          "While Q1 asked about the specific warehouse and Q2 asked about the surrounding area, the witness volunteered total geographic ignorance ('don't even know where that is') in March before admitting he had driven through that part of town.",
        inferenceBridge:
          "Driving through the Hargrove Street part of town requires knowing where that area is, contradicting his volunteered claim that he does not even know where Hargrove Street is located.",
      },
      {
        id: "mw-4",
        claim1Quote: "Around 10, maybe 10:30. I had work the next morning.",
        claim2Quote: "It was late. Midnight maybe. I had trouble sleeping.",
        turnIndex1: 3,
        turnIndex2: 4,
        topic: "Bedtime Timeline",
        proposedType: "INFERENTIAL",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness shifted his bedtime by 90–120 minutes and reversed the surrounding narrative from sleeping early for work to staying up late with insomnia.",
        inferenceBridge:
          "Going to sleep by 10:00–10:30 PM because of work the next morning cannot coexist with staying awake until midnight with trouble sleeping.",
      },
      {
        id: "mw-5",
        claim1Quote: "No, I was alone.",
        claim2Quote: "My neighbor, Tom, might have seen me. We waved or something in the parking lot.",
        turnIndex1: 2,
        turnIndex2: 3,
        topic: "Evening Contact & Presence",
        proposedType: "INFERENTIAL",
        samePredicate: false,
        mutuallyExclusive: false,
        compossible: true,
        explanation:
          "Witness claimed he was alone inside all evening when asked if he spoke to anyone, but later recalled waving to his neighbor Tom in the parking lot.",
        inferenceBridge:
          "Waving to a neighbor in the parking lot places the witness outside interacting with another person, undermining his claim of being completely alone at home—though Q1 asked about speaking while Q2 asked about being seen.",
      },
      {
        id: "mw-6",
        claim1Quote: "I ordered pizza around 7pm and watched TV.",
        claim2Quote: "I might have done both. I don't remember exactly, it was almost a year ago.",
        turnIndex1: 1,
        turnIndex2: 2,
        topic: "Dinner / Errands (Pizza vs. Groceries)",
        proposedType: "FALSE_POSITIVE",
        samePredicate: false,
        mutuallyExclusive: false,
        compossible: true,
        explanation:
          "Ordering pizza and picking up groceries are non-exclusive activities, and the witness explicitly reconciled them as normal memory imprecision nearly a year later.",
        inferenceBridge: null,
      },
    ],
  },
  {
    id: "elena-vasquez",
    title: "Elena Vasquez — Corporate Wire Fraud",
    subtitle: "Tests imprecise time/currency FPs + AM/PM meridiem conflict",
    witnessName: "Elena Vasquez",
    transcript1Label: "Deposition 1 — January 12, 2024",
    transcript2Label: "Deposition 2 — August 19, 2024",
    transcript1: ELENA_VASQUEZ_TRANSCRIPT_1,
    transcript2: ELENA_VASQUEZ_TRANSCRIPT_2,
    sampleCandidates: [
      {
        id: "ev-1",
        claim1Quote: "No, I never signed that addendum. I had not even seen it.",
        claim2Quote: "Yes, I signed the addendum before lunch that day.",
        turnIndex1: 3,
        turnIndex2: 3,
        topic: "Execution of Fee Addendum",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Direct reversal from an emphatic denial of ever signing or seeing the fee addendum to admitting she signed it before lunch.",
        inferenceBridge: null,
      },
      {
        id: "ev-2",
        claim1Quote: "At 8:00 AM sharp, right as I logged in.",
        claim2Quote: "It came in at 8:05 PM that evening after the banks closed.",
        turnIndex1: 4,
        turnIndex2: 4,
        topic: "Wire Confirmation Timestamp (AM vs. PM)",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Although the clock digits look 5 minutes apart, the testimony conflicts by 12 hours and 5 minutes (8:00 AM morning login vs. 8:05 PM after banks closed).",
        inferenceBridge: null,
      },
      {
        id: "ev-3",
        claim1Quote: "No, I had zero access to that account. Only the CFO had credentials.",
        claim2Quote: "I logged into the Cayman portal and initiated the $120,000 wire myself.",
        turnIndex1: 5,
        turnIndex2: 5,
        topic: "Cayman Escrow Account Access",
        proposedType: "INFERENTIAL",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness denied having any credentials or access to the Cayman escrow account, yet later described personally logging into the Cayman portal to send a $120,000 wire.",
        inferenceBridge:
          "Logging into the Cayman portal and executing a $120,000 wire requires valid credentials and account access, which directly refutes her claim that only the CFO had credentials.",
      },
      {
        id: "ev-4",
        claim1Quote: "Around 8:00 AM. I had an early client call.",
        claim2Quote: "8:05 AM, according to the badge log.",
        turnIndex1: 1,
        turnIndex2: 1,
        topic: "Office Arrival Time",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: false,
        compossible: true,
        explanation:
          "5-minute difference between an approximate estimate ('Around 8:00 AM') and an exact badge timestamp ('8:05 AM') is normal human imprecision.",
        inferenceBridge: null,
      },
      {
        id: "ev-5",
        claim1Quote: "Around $50,000, roughly in that ballpark.",
        claim2Quote: "It was $48,500.",
        turnIndex1: 2,
        turnIndex2: 2,
        topic: "Apex Holdings Invoice Amount",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: false,
        compossible: true,
        explanation:
          "3% difference between a hedged ballpark estimate ('Around $50,000, roughly') and the exact $48,500 invoice figure is not a contradiction.",
        inferenceBridge: null,
      },
    ],
  },
  {
    id: "david-park",
    title: "David Park — Auto Collision Alibi",
    subtitle: "Court-reporter numbered lines + objections + color/device conflicts",
    witnessName: "David Park",
    transcript1Label: "Deposition 1 — May 2, 2023",
    transcript2Label: "Deposition 2 — November 18, 2023",
    transcript1: DAVID_PARK_TRANSCRIPT_1,
    transcript2: DAVID_PARK_TRANSCRIPT_2,
    sampleCandidates: [
      {
        id: "dp-1",
        claim1Quote: "The traffic light was green. I remember looking straight up at it.",
        claim2Quote: "The traffic light was red, I admit I tried to beat the yellow.",
        turnIndex1: 1,
        turnIndex2: 1,
        topic: "Traffic Signal Color",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness explicitly testified the intersection signal was green, then later admitted the light was red.",
        inferenceBridge: null,
      },
      {
        id: "dp-2",
        claim1Quote: "No, I was completely alone in the car.",
        claim2Quote: "My coworker Sam was sitting in the front passenger seat.",
        turnIndex1: 2,
        turnIndex2: 2,
        topic: "Vehicle Occupancy",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness claimed he was completely alone in the sedan, then admitted his coworker Sam was in the front passenger seat.",
        inferenceBridge: null,
      },
      {
        id: "dp-3",
        claim1Quote: "No, my phone was turned off in the glove compartment the entire drive.",
        claim2Quote: "I called my dispatcher from the driver's seat right as I braked.",
        turnIndex1: 4,
        turnIndex2: 4,
        topic: "Phone Usage During Drive",
        proposedType: "INFERENTIAL",
        samePredicate: true,
        mutuallyExclusive: true,
        compossible: false,
        explanation:
          "Witness swore his phone remained powered off in the glove compartment the entire drive, then admitted calling his dispatcher from the driver's seat while braking.",
        inferenceBridge:
          "Placing a call to a dispatcher while braking requires an active, accessible phone in the driver's hand or mount—impossible if it was powered off inside the glove compartment.",
      },
      {
        id: "dp-4",
        claim1Quote: "About 100 feet away, give or take.",
        claim2Quote: "It was 105 feet according to the diagram.",
        turnIndex1: 3,
        turnIndex2: 3,
        topic: "Distance to Crosswalk",
        proposedType: "DIRECT",
        samePredicate: true,
        mutuallyExclusive: false,
        compossible: true,
        explanation:
          "A 5-foot (5%) difference between an approximate visual estimate ('About 100 feet') and a diagram measurement ('105 feet') is normal imprecise language.",
        inferenceBridge: null,
      },
    ],
  },
];
