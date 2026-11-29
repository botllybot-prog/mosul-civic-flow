import { createFileRoute, Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { erpQuery } from '@/features/erp/queries';
import { Mailbox } from '@/features/erp/mailbox';

export const Route = createFileRoute('/_authenticated/unit/$unitId')({
  validateSearch: (search: Record<string, unknown>): { book?: string; compose?: boolean } => ({
    ...(typeof search['book'] === 'string' ? { book: search['book'] } : {}),
    ...(search['compose'] === true || search['compose'] === 'true' ? { compose: true } : {}),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(erpQuery),
  head: () => ({ meta: [
    { title: 'بريد الأقسام والقطاعات | بلدية الموصل' },
    { name: 'description', content: 'صفحة البريد الوارد والصادر لكل قسم وقطاع في بلدية الموصل.' },
    { property: 'og:title', content: 'بريد الأقسام والقطاعات | بلدية الموصل' },
    { property: 'og:description', content: 'استلام الكتب المحالة ومعالجتها وتوقيعها في بلدية الموصل.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  errorComponent: Failed,
  notFoundComponent: () => <p className="empty-state" dir="rtl">الصفحة غير موجودة. <Link className="text-primary underline" to="/">العودة للرئيسية</Link></p>,
  component: Page,
});

function Failed({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return <div className="empty-state" dir="rtl"><p>تعذر تحميل البريد.</p><button className="text-primary underline" onClick={() => { void router.invalidate(); reset(); }}>إعادة المحاولة</button></div>;
}

function Page() {
  const { unitId } = Route.useParams();
  const { book, compose } = Route.useSearch();
  const { data } = useSuspenseQuery(erpQuery);
  return <Mailbox data={data} box={unitId} {...(book ? { openBook: book } : {})} compose={compose === true}/>;
}
