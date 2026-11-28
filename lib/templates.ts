import type { VideoTemplate } from '@/types/studio';

export interface StylePresetChip {
  id: string;
  label: string;
  instruction: string;
}

export const STYLE_PRESETS: StylePresetChip[] = [
  {
    id: 'map-expedition',
    label: 'Map & Expedition',
    instruction:
      'Use dark cartographic map routes with glowing waypoint lines, chapter openers, and geographic distance stats.',
  },
  {
    id: 'case-mystery',
    label: 'Case File & Mystery',
    instruction:
      'Use investigative evidence boards with connected suspect/clue nodes, CLOSED FILE chapter cards, and UNCONFIRMED / CONFIRMED stamps.',
  },
  {
    id: 'two-theories',
    label: 'Two-Theory Debate',
    instruction:
      'Contrast conflicting narratives using side-by-side comparison-vs boards, key twist stamps, and sharp crimson vs indigo accents.',
  },
  {
    id: 'tech-numbers',
    label: 'Bold Stats & Expose',
    instruction:
      'Lead with oversized stat-stamp callouts, tabular financial/technical numbers, and fast kinetic chapter cuts.',
  },
  {
    id: 'timeline-arc',
    label: 'Chronological Timeline',
    instruction:
      'Build a year-by-year timeline-flow progression with turning point stamps and clean historical chapter cards.',
  },
];

export const STARTER_TEMPLATES: VideoTemplate[] = [
  {
    id: 'historical-map-mission',
    title: 'Historical Map & Mission',
    subtitle: 'Coordinate routes, mission waypoints, and chapter cards over dark cartography.',
    aspectRatio: '16:9',
    durationLabel: '40s',
    category: 'Geography & History',
    defaultMode: 'describe',
    starterPrompt:
      'Trace the 1914 Endurance expedition across the Weddell Sea: departure from South Georgia, ship trapped in pack ice, 800-mile lifeboat crossing, and full crew rescue.',
    styleDirection:
      'Dark cartographic map routes with animated waypoint lines, crimson/amber coordinate pins, survival stats, and crisp chapter openers.',
    visualKind: 'historical-map',
  },
  {
    id: 'closed-file-mystery',
    title: 'Closed File & Mystery',
    subtitle: 'Investigative evidence boards, connected clues, and UNCONFIRMED stamps.',
    aspectRatio: '9:16',
    durationLabel: '36s',
    category: 'Investigation',
    defaultMode: 'describe',
    starterPrompt:
      'Break down the 1971 D.B. Cooper skyjacking case: boarding Flight 305, the $200,000 ransom demand, the mid-air jump over Washington forests, and the 1980 riverbank cash discovery.',
    styleDirection:
      'Case-file investigative mood with CLOSED FILE chapter cards, connected evidence-board nodes, and bold UNCONFIRMED / KEY TWIST stamps.',
    visualKind: 'closed-file',
  },
  {
    id: 'two-theories-debate',
    title: 'Two Theories & Debate',
    subtitle: 'Split comparison boards contrasting official records against rival hypotheses.',
    aspectRatio: '16:9',
    durationLabel: '38s',
    category: 'Analysis & Debate',
    defaultMode: 'describe',
    starterPrompt:
      'Compare the two competing theories behind the Bronze Age Collapse: sudden Sea Peoples invasions versus systemic drought and trade-network failure.',
    styleDirection:
      'Split comparison-vs boards with contrasting indigo vs amber accents, evidence nodes, and verdict stamps.',
    visualKind: 'two-theories',
  },
  {
    id: 'tech-numbers-breakdown',
    title: 'Tech & Numbers Breakdown',
    subtitle: 'High-impact tabular metrics, scale reveals, and crisp analytical framing.',
    aspectRatio: '9:16',
    durationLabel: '30s',
    category: 'Tech & Economics',
    defaultMode: 'describe',
    starterPrompt:
      'Explain how a single undersea fiber cable outage in the Red Sea disrupted 25% of Europe-to-Asia data traffic and how global routing recovered in 72 hours.',
    styleDirection:
      'Bold stat-stamp callouts, map route chokepoints, network nodes, and fast documentary pacing.',
    visualKind: 'tech-numbers',
  },
  {
    id: 'timeline-turning-points',
    title: 'Timeline & Turning Points',
    subtitle: 'Chronological milestones and pivotal shifts across a multi-year arc.',
    aspectRatio: '16:9',
    durationLabel: '42s',
    category: 'Chronicle',
    defaultMode: 'describe',
    starterPrompt:
      'Chart the 5-year race from the first 1957 Sputnik orbital beep to the 1962 Cuban orbital reconnaissance milestone and 1969 lunar landing.',
    styleDirection:
      'Chronological timeline-flow scenes with milestone dates, chapter cards, and CONFIRMED historical stamps.',
    visualKind: 'timeline-points',
  },
  {
    id: 'investigative-reel',
    title: 'Deep-Dive Vertical Reel',
    subtitle: 'Fast-paced 9:16 documentary hook built for high-retention mobile storytelling.',
    aspectRatio: '9:16',
    durationLabel: '32s',
    category: 'Short Documentary',
    defaultMode: 'describe',
    starterPrompt:
      'Tell the true story of how a tiny typo in a 1962 Mariner 1 rocket guidance equation cost $18.5 million in 293 seconds.',
    styleDirection:
      'Tight 9:16 documentary chapters, dramatic cost stat-stamps, comparison of intended vs faulty code, and sharp kinetic captions.',
    visualKind: 'investigative-reel',
  },
];
