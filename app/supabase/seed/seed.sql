-- =============================================================================
-- MOCTI Digital Delivery Tracker - seed data
-- =============================================================================
-- Loads:
--   - 4 pillars, 3 tracks, 9 themes (brief section 9.1-9.3)
--   - 6 partners (brief 9.4)
--   - 29 network links (prototype D3 data block)
--   - 17 workstreams (prototype kanban)
--   - 11 pipeline engagements (prototype pipeline table)
--   - 34 recognised days (brief 9.8)
--   - 3 principal moments (brief 9.9 minus the TBC ECOWAS row, see DECISION)
--
-- Idempotent: uses ON CONFLICT to allow safe re-runs.
-- Run against the live database via the Supabase MCP execute_sql tool.
-- =============================================================================

-- ---- Pillars ----
insert into public.pillars (id, num, name) values
  ('p1', 'P1', 'Fundraising'),
  ('p2', 'P2', 'Partner Coordination'),
  ('p3', 'P3', 'Strategic Comms'),
  ('p4', 'P4', 'Advocacy')
on conflict (id) do nothing;

-- ---- Tracks ----
insert into public.tracks (id, name) values
  ('t1', 'AI'),
  ('t2', 'DPG'),
  ('t3', 'DPI')
on conflict (id) do nothing;

-- ---- Themes ----
insert into public.themes (id, name) values
  ('th1', 'Financial Inclusion'),
  ('th2', 'Digital ID'),
  ('th3', 'Data Exchange'),
  ('th4', 'Digital Skills'),
  ('th5', 'Youth Employment'),
  ('th6', 'Digital Access'),
  ('th7', 'EdTech'),
  ('th8', 'Digital Economy'),
  ('th9', 'Digital Justice')
on conflict (id) do nothing;

-- ---- Partners ----
-- Brief 9.4. Notes carried over from the prototype's D3 data block.
insert into public.partners
  (id, name, is_ta, status, stage, lead, focus_areas, size_weight, note)
values
  ('pa1', 'Gates Foundation', false, 'Active', 'Active', 'Akwasi',
   array['AI', 'Financial Inclusion', 'Digital ID', 'DPI', 'Data Exchange'],
   32,
   'Anchor strategic partner. Three engagements in flight across AI, DPI and Digital ID.'),
  ('pa2', 'Mastercard Foundation', false, 'Active', 'Engaged', 'TBC',
   array['Digital Skills', 'Youth Employment', 'Digital Access and Connectivity', 'EdTech', 'Digital Economy and Innovation'],
   30,
   'Focused on the youth-digital nexus. Three of five tracks engaged.'),
  ('pa3', 'UNDP', true, 'TA Live', 'Active', 'Akwasi',
   array['Fundraising', 'Advocacy'],
   22,
   'Technical assistance partner, not a direct funder. Workplan agreed.'),
  ('pa4', 'UNIDO', true, 'TA Scoping', 'Engaged', 'TBC',
   array['AI'],
   22,
   'Technical assistance partner. Scoping conversation underway on AI track.'),
  ('pa5', 'World Bank', false, 'Active', 'Active', 'TBC',
   array['DPI', 'DPG'],
   30,
   'Active partner via the Digital Transformation Project. DPI co-design in flight.'),
  ('pa6', 'UNICEF', false, 'Active', 'Engaged', 'TBC',
   array['EdTech', 'Digital Skills'],
   24,
   'Two engagements: EdTech joint pilot scoping, Digital Skills at intro stage.')
on conflict (id) do nothing;

-- ---- Network links ----
-- Lifted verbatim from the prototype's D3 data.links array.
insert into public.network_links (source_id, source_type, target_id, target_type) values
  -- Gates Foundation
  ('pa1', 'partner', 't1',  'track'),
  ('pa1', 'partner', 'th1', 'theme'),
  ('pa1', 'partner', 'th2', 'theme'),
  ('pa1', 'partner', 't3',  'track'),
  ('pa1', 'partner', 'th3', 'theme'),
  -- Mastercard Foundation
  ('pa2', 'partner', 'th4', 'theme'),
  ('pa2', 'partner', 'th5', 'theme'),
  ('pa2', 'partner', 'th6', 'theme'),
  ('pa2', 'partner', 'th7', 'theme'),
  ('pa2', 'partner', 'th8', 'theme'),
  -- UNDP, UNIDO
  ('pa3', 'partner', 'p1', 'pillar'),
  ('pa3', 'partner', 'p4', 'pillar'),
  ('pa4', 'partner', 't1', 'track'),
  -- World Bank, UNICEF
  ('pa5', 'partner', 't3',  'track'),
  ('pa5', 'partner', 't2',  'track'),
  ('pa6', 'partner', 'th7', 'theme'),
  ('pa6', 'partner', 'th4', 'theme'),
  -- Themes to tracks
  ('th1', 'theme', 't1', 'track'),
  ('th2', 'theme', 't3', 'track'),
  ('th3', 'theme', 't3', 'track'),
  ('th4', 'theme', 't2', 'track'),
  ('th7', 'theme', 't2', 'track'),
  ('th8', 'theme', 't2', 'track'),
  ('th5', 'theme', 't2', 'track'),
  ('th6', 'theme', 't3', 'track'),
  -- Tracks to fundraising pillar
  ('t1', 'track', 'p1', 'pillar'),
  ('t2', 'track', 'p1', 'pillar'),
  ('t3', 'track', 'p1', 'pillar'),
  -- Digital Justice theme to Advocacy pillar
  ('th9', 'theme', 'p4', 'pillar')
on conflict (source_id, source_type, target_id, target_type) do nothing;

-- ---- Workstreams (kanban cards from the prototype) ----
-- 17 rows total. Date format: 2026 calendar inferred from brief context
-- (today is 18 May 2026). ONGOING and INTERNAL use due_label per brief 9.6.
insert into public.workstreams (pillar_id, title, status, owner, due_date, due_label, sort_order) values
  -- P1 Fundraising
  ('p1', 'Gates AI partnership pitch',                                    'on_track', 'Akwasi', '2026-05-30', null,       0),
  ('p1', 'Mastercard youth digital pitch',                                'at_risk',  'TBC',    '2026-06-15', null,       1),
  ('p1', 'World Bank DPI alignment note',                                 'on_track', 'TBC',    null,         'ONGOING',  2),
  ('p1', 'TBI Reimagined State definition for SL track',                  'blocked',  'TBC',    null,         'INTERNAL', 3),
  ('p1', 'Sub-track naming (AI / DPG / DPI)',                             'blocked',  'Team',   null,         'INTERNAL', 4),
  -- P2 Partner Coordination
  ('p2', 'Close full partner roster',                                     'on_track', 'Mariama','2026-05-25', null,       0),
  ('p2', 'Convening concept note',                                        'on_track', 'Idris',  '2026-06-05', null,       1),
  ('p2', 'Council snapshot review (IEAC)',                                'at_risk',  'TBC',    '2026-06-30', null,       2),
  ('p2', 'Dec 2027 outcome statement',                                    'blocked',  'Akwasi', null,         'INTERNAL', 3),
  -- P3 Strategic Comms
  ('p3', 'Recognised days publishing calendar',                           'on_track', 'TBC',    '2026-05-22', null,       0),
  ('p3', 'Three-Year Look-Back product',                                  'on_track', 'TBC',    '2026-07-30', null,       1),
  ('p3', 'Forward Plan product',                                          'on_track', 'TBC',    '2026-07-30', null,       2),
  ('p3', 'Standing formats library (video / pack / bubble / card)',       'on_track', 'TBC',    '2026-05-30', null,       3),
  -- P4 Advocacy
  ('p4', 'IGF talking points (Minister, VP, CM)',                         'on_track', 'Hafsatu',         '2026-05-20', null,      0),
  ('p4', 'Digital Justice thematic list',                                 'at_risk',  'Hafsatu',         '2026-05-25', null,      1),
  ('p4', 'UNDP / ECOWAS Digital Justice proposal',                        'on_track', 'Hafsatu + Akwasi','2026-06-30', null,      2),
  ('p4', 'Principals'' calendar tracker',                                 'on_track', 'Hafsatu',         null,         'ONGOING', 3);

-- ---- Pipeline engagements ----
-- 11 rows from the prototype's pipeline section. updated_at preserved as the
-- "Updated" column in the prototype (year inferred as 2026). Lead "AKW" in the
-- prototype is normalised to "Akwasi" per brief 9.4.
insert into public.pipeline_engagements
  (partner_id, track_or_theme, stage, status, lead, next_action, updated_at)
values
  ('pa1', 'AI',               'Active',  'Active',      'Akwasi', 'Q3 grant proposal in draft',              '2026-05-12'),
  ('pa1', 'DPI',              'Engaged', 'Active',      'Akwasi', 'Joint scoping note with Gates DPI team',  '2026-05-08'),
  ('pa1', 'Digital ID',       'Pitched', 'Active',      'Akwasi', 'Awaiting response from Gates programme',  '2026-05-02'),
  ('pa2', 'Digital Skills',   'Engaged', 'Active',      'TBC',    'Pitch deck v2 with revised numbers',      '2026-05-14'),
  ('pa2', 'EdTech',           'Mapped',  'Exploratory', 'TBC',    'Discovery call to be set up',             default),
  ('pa2', 'Youth Employment', 'Engaged', 'Active',      'TBC',    'Concept note draft',                      '2026-05-10'),
  ('pa3', 'Fundraising',      'Active',  'TA Live',     'Akwasi', 'Workplan agreed, milestones being set',   '2026-05-16'),
  ('pa4', 'AI',               'Engaged', 'TA Scoping',  'TBC',    'Scoping conversation in progress',        '2026-05-05'),
  ('pa5', 'DPI',              'Active',  'Active',      'TBC',    'Co-design session for DTP next phase',    '2026-05-15'),
  ('pa6', 'EdTech',           'Engaged', 'Active',      'TBC',    'Joint pilot scoping',                     '2026-05-09'),
  ('pa6', 'Digital Skills',   'Mapped',  'Exploratory', 'TBC',    'Intro meeting to be arranged',            default);

-- ---- Recognised days ----
-- 34 rows from brief 9.8. messaging_angle left null for admins to fill in.
insert into public.recognised_days (date, name, why_it_matters, lead_time_tier, priority, product_formats) values
  ('2026-05-17', 'World Telecommunication and Information Society Day',
    'Internet access, connectivity, resilient digital infrastructure, digital inclusion',
    'big', 'high', array['short_video','info_pack','info_bubble','news_card']),
  ('2026-05-21', 'Global Accessibility Awareness Day',
    'Digital accessibility, inclusive design, disability justice online',
    'big', 'high', array['short_video','info_pack','news_card']),
  ('2026-06-18', 'International Day for Countering Hate Speech',
    'Online hate, platform accountability, discrimination, digital civic safety',
    'big', 'high', array['info_pack','info_bubble','news_card']),
  ('2026-07-15', 'World Youth Skills Day',
    'Youth digital skills, AI skills, fair access to future work',
    'medium', 'high', array['short_video','info_bubble']),
  ('2026-07-18', 'Nelson Mandela International Day',
    'Social justice, human rights, anti-racism, civic action',
    'medium', 'medium', array['news_card']),
  ('2026-08-12', 'International Youth Day',
    'Youth participation, digital citizenship, youth-led governance',
    'medium', 'medium', array['short_video','news_card']),
  ('2026-09-08', 'International Literacy Day',
    'Digital literacy, media literacy, information inequality',
    'medium', 'medium', array['info_pack','news_card']),
  ('2026-09-15', 'International Day of Democracy',
    'Digital democracy, civic tech, online participation, disinformation',
    'big', 'high', array['info_pack','info_bubble','short_video']),
  ('2026-09-16', 'International Day of Science, Technology and Innovation for the South',
    'Technology equity, Global South innovation, fair access to knowledge',
    'medium', 'medium', array['info_pack','news_card']),
  ('2026-09-28', 'International Day for Universal Access to Information',
    'Access to information, transparency, open government, digital public records',
    'big', 'high', array['info_pack','short_video']),
  ('2026-10-11', 'International Day of the Girl',
    'Gender digital divide, girls in tech, safe and meaningful access to technology',
    'medium', 'medium', array['short_video','info_bubble']),
  ('2026-10-14', 'World Standards Day',
    'Digital standards, interoperability, AI and tech governance, trusted systems',
    'big', 'high', array['info_pack']),
  ('2026-10-21', 'Global Encryption Day',
    'Privacy, encryption, secure communications, human rights online',
    'big', 'high', array['info_pack','info_bubble']),
  ('2026-10-24', 'World Development Information Day',
    'ICT for development, public information, youth awareness, development justice',
    'small', 'medium', array['news_card']),
  ('2026-10-29', 'International Internet Day',
    'Internet history, access, digital rights, widely observed not a UN day',
    'small', 'low', array['news_card']),
  ('2026-11-10', 'World Science Day for Peace and Development',
    'Responsible technology, public debate on emerging science, science justice',
    'medium', 'medium', array['info_pack','news_card']),
  ('2026-11-25', 'International Day for the Elimination of Violence against Women',
    'Online gender-based violence, digital abuse, platform accountability',
    'big', 'high', array['info_pack','short_video']),
  ('2026-11-30', 'Computer Security Day',
    'Cybersecurity awareness, data protection habits, safer digital communities',
    'small', 'medium', array['info_bubble','news_card']),
  ('2026-12-03', 'International Day of Persons with Disabilities',
    'Digital accessibility, assistive technology, inclusive public services',
    'medium', 'medium', array['short_video','info_pack']),
  ('2026-12-10', 'Human Rights Day',
    'Digital rights, privacy, freedom of expression, online civic space',
    'big', 'high', array['info_pack','short_video']),
  ('2027-01-24', 'International Day of Education',
    'Digital education, equitable EdTech, connectivity for learners',
    'medium', 'medium', array['info_pack','news_card']),
  ('2027-01-28', 'Data Protection Day',
    'Privacy, data governance, AI governance, personal data rights',
    'big', 'high', array['info_pack','info_bubble']),
  ('2027-02-09', 'Safer Internet Day',
    'Online safety, cyberbullying, children''s rights online, digital identity',
    'big', 'high', array['short_video','info_pack']),
  ('2027-02-11', 'International Day of Women and Girls in Science',
    'Gender equality in STEM, women in technology, inclusive innovation',
    'medium', 'medium', array['short_video','news_card']),
  ('2027-02-13', 'World Radio Day',
    'Access to information, community media, public-interest communication, AI and media',
    'small', 'medium', array['news_card']),
  ('2027-02-20', 'World Day of Social Justice',
    'Inequality, labour rights, fair digital economy, platform work justice',
    'medium', 'high', array['info_pack']),
  ('2027-03-04', 'World Engineering Day for Sustainable Development',
    'Responsible engineering, inclusive infrastructure, technology for public good',
    'small', 'low', array['news_card']),
  ('2027-03-08', 'International Women''s Day',
    'Gender justice, online safety, women''s digital leadership',
    'big', 'high', array['short_video','info_pack']),
  ('2027-03-12', 'World Day Against Cyber Censorship',
    'Internet freedom, anti-censorship, circumvention, digital repression',
    'big', 'high', array['info_pack','info_bubble']),
  ('2027-03-21', 'International Day for the Elimination of Racial Discrimination',
    'Online racism, algorithmic discrimination, hate speech, digital civil rights',
    'medium', 'medium', array['info_pack','news_card']),
  ('2027-04-02', 'International Fact-Checking Day',
    'Misinformation, disinformation, media literacy, information integrity',
    'medium', 'medium', array['short_video','info_bubble']),
  ('2027-04-21', 'World Creativity and Innovation Day',
    'Responsible innovation, inclusive tech, technology for sustainable development',
    'small', 'low', array['news_card']),
  ('2027-04-22', 'International Girls in ICT Day',
    'Girls in tech, gender digital divide, ICT careers',
    'medium', 'medium', array['short_video','info_bubble']),
  ('2027-05-03', 'World Press Freedom Day',
    'Digital journalism, online attacks on journalists, censorship, freedom of expression',
    'big', 'high', array['info_pack','short_video']);

-- ---- Principal moments ----
-- DECISION: brief 9.9 lists four moments. Three are dated (IGF, 21-22 May 2026,
-- one row per principal). The fourth (ECOWAS Convening) is TBC for both date
-- and end date. principal_moments.date is NOT NULL per brief section 4, so the
-- TBC row cannot be inserted as-is. Skipping it here; will revisit once the
-- date lands, or relax the column to nullable if more TBC moments accumulate.
-- See brief section 11 ("decisions still open") for the ECOWAS date.
insert into public.principal_moments
  (date, end_date, principal, event_name, location, talking_points_status, notes)
values
  ('2026-05-21', '2026-05-22', 'Minister', 'Internet Governance Forum', 'Freetown', 'in_progress',
   'Minister Salima Bah speech. Talking points draft due 20 May. Overlaps with Global Accessibility Awareness Day.'),
  ('2026-05-21', '2026-05-22', 'VP', 'Internet Governance Forum', 'Freetown', 'in_progress',
   'Vice President speech. Talking points draft due 20 May.'),
  ('2026-05-21', '2026-05-22', 'Chief Minister', 'Internet Governance Forum', 'Freetown', 'in_progress',
   'Chief Minister speech. Talking points draft due 20 May.');
