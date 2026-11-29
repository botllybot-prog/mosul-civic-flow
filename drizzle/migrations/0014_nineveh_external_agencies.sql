CREATE TABLE public.external_agencies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL UNIQUE,
 category text NOT NULL DEFAULT 'دوائر خدمية',
 official_name text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.external_agencies TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.external_agencies TO authenticated;
GRANT ALL ON public.external_agencies TO service_role;
ALTER TABLE public.external_agencies ENABLE ROW LEVEL SECURITY;
CREATE POLICY external_agencies_read ON public.external_agencies FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.is_registry()));
CREATE POLICY external_agencies_add ON public.external_agencies FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY external_agencies_edit ON public.external_agencies FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY external_agencies_remove ON public.external_agencies FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
INSERT INTO public.external_agencies(name,category,official_name) VALUES
('ديوان محافظة نينوى','المحافظة والإدارة المحلية','ديوان محافظة نينوى'),
('مجلس محافظة نينوى','المحافظة والإدارة المحلية','مجلس محافظة نينوى'),
('الدائرة المالية والإدارية في محافظة نينوى','المحافظة والإدارة المحلية','الدائرة المالية والادارية في نينوى'),
('مديرية بلديات نينوى','البلديات والإعمار','مديرية بلديات نينوى'),
('مديرية طرق وجسور نينوى','البلديات والإعمار','مديرية طرق وجسور نينوى'),
('مديرية التخطيط العمراني في نينوى','البلديات والإعمار','مديرية التخطيط العمراني نينوى'),
('مديرية مباني نينوى','البلديات والإعمار','مديرية مباني نينوى'),
('مديرية إسكان نينوى','البلديات والإعمار','مديرية إسكان نينوى'),
('دائرة المجاري','الماء والمجاري والموارد المائية','مديرية مجاري نينوى'),
('دائرة ماء نينوى','الماء والمجاري والموارد المائية','مديرية ماء نينوى'),
('مديرية الموارد المائية في نينوى','الماء والمجاري والموارد المائية','مديرية الموارد المائية في نينوى'),
('فرع توزيع كهرباء أطراف نينوى','الكهرباء والطاقة','فرع توزيع كهرباء أطراف نينوى'),
('فرع توزيع كهرباء مركز نينوى','الكهرباء والطاقة','فرع توزيع كهرباء مركز نينوى'),
('دائرة الآثار','الآثار والثقافة والسياحة','مفتشية آثار وتراث نينوى'),
('مديرية ثقافة نينوى','الآثار والثقافة والسياحة',''),
('مديرية بيئة نينوى','الصحة والبيئة','مديرية بيئة نينوى'),
('دائرة صحة نينوى','الصحة والبيئة','دائرة صحة نينوى'),
('مديرية زراعة نينوى','الزراعة والخدمات','مديرية زراعة نينوى'),
('مديرية شباب ورياضة نينوى','الزراعة والخدمات','مديرية شباب ورياضة نينوى'),
('مديرية العمل والشؤون الاجتماعية في نينوى','الزراعة والخدمات','مديرية العمل والشؤون الاجتماعية نينوى'),
('المديرية العامة لتربية نينوى','التربية والتعليم','المديرية العامة لتربية نينوى'),
('جامعة الموصل','التربية والتعليم','جامعة الموصل'),
('جامعة نينوى','التربية والتعليم','جامعة نينوى'),
('الجامعة التقنية الشمالية','التربية والتعليم','الجامعة التقنية الشمالية'),
('مديرية اتصالات ومعلوماتية نينوى','الاتصالات والخدمات',''),
('مديرية الدفاع المدني في نينوى','السلامة والخدمات',''),
('مديرية مرور نينوى','السلامة والخدمات','مديرية مرور نينوى'),
('قيادة شرطة نينوى','السلامة والخدمات','قيادة شرطة نينوى'),
('هيئة استثمار نينوى','الإدارة والخدمات الاقتصادية','هيئة استثمار نينوى'),
('مديرية التسجيل العقاري في نينوى','الإدارة والخدمات الاقتصادية',''),
('مديرية التخطيط في نينوى','الإدارة والخدمات الاقتصادية',''),
('مديرية الوقف السني في نينوى','الأوقاف',''),
('مديرية الوقف الشيعي في نينوى','الأوقاف','');