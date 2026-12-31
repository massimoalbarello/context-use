import { publicDocument } from './document.tsx';
export const publicNotFoundHtml = () =>
  publicDocument({
    title: 'Public content not found',
    children: (
      <article>
        <h1>Public content not found</h1>
        <p>This address is unavailable.</p>
        <p>
          <a href="/public/directory">Browse public content</a> or use the{' '}
          <a href="/llms.txt">AI reading guide</a>.
        </p>
      </article>
    ),
  });
