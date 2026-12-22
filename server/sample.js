// A small site for the tests. The real content can change at any time, and the tests run
// before every deploy, so they must not depend on it.
import { cleanContent } from '../src/shared/schema.js';

export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const job = (name, start, end = '') => ({ icon: '/media/job.png', name, company: `${name} Ltd`, role: 'Developer', place: 'Here', start, end, summary: `What ${name} is.`, points: ['One', 'Two'], stack: ['Dart'], links: [{ label: 'Site', url: 'https://example.com/' }] });
const project = (name) => ({ icon: '/media/project.png', name, url: `https://github.com/sam/${name}`, repo: `sam/${name}`, stars: 3, summary: `What ${name} does.`, points: ['One'], stack: ['Swift'] });

export const sample = cleanContent({
  profile: { photo: '/media/photo.png', name: 'Sam Sample', role: 'Developer', role2: 'Writer', phone: '+1 555 0100', place: 'Here', intro: 'I build things.', skills: ['Dart', 'Swift'], status: 'Open to work', resume: '/media/sam.pdf' },
  about: { summary: 'First.\n\nSecond.', facts: [{ label: 'Languages', value: 'English' }], servicesTitle: 'How I can help', services: [{ title: 'Apps', text: 'From start to end.' }] },
  skills: [{ name: 'Mobile', note: 'Expert', items: ['Dart', 'Swift'] }],
  experience: [job('First Job', '2024-10'), job('Second Job', '2021-06', '2024-09'), job('Third Job', '2020-01', '2021-05')],
  projects: [project('one'), project('two')],
  contact: { headline: 'Write to me', text: 'Any time.', email: 'sam@example.com', links: [{ label: 'GitHub', note: '@sam', url: 'https://github.com/sam' }] },
  site: { title: 'Sam Sample, Developer', description: 'A sample.' },
});
