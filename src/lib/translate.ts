import type { TranslateTopic } from './api';

/** Practice → Translate topics, in groups (AI writes the sentences for the one picked). */
export const TRANSLATE_TOPIC_GROUPS: { title: string; topics: [TranslateTopic, string][] }[] = [
  { title: 'Every day at work', topics: [['other', 'Daily work'], ['meeting', 'Meetings'], ['email', 'Emails'], ['call', 'Calls & video calls'], ['smalltalk', 'Small talk'], ['presentation', 'Presentations']] },
  { title: 'Tech', topics: [['it', 'Software & IT'], ['testing', 'QA & testing'], ['devops', 'Cloud & DevOps'], ['data', 'Data & AI']] },
  { title: 'Business', topics: [['customer', 'Customers'], ['sales', 'Sales & marketing'], ['negotiation', 'Negotiation'], ['project', 'Projects & planning'], ['leader', 'Leadership'], ['hr', 'HR & hiring'], ['finance', 'Finance & budget']] },
  { title: 'Career & exams', topics: [['interview', 'Job interview'], ['toeic', 'TOEIC'], ['travel', 'Business travel']] }
];
export const TRANSLATE_TOPICS: [TranslateTopic, string][] = TRANSLATE_TOPIC_GROUPS.flatMap((g) => g.topics);
export const translateTopicLabel = (id: string) => TRANSLATE_TOPICS.find(([t]) => t === id)?.[1] ?? id;
