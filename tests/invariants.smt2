; z3 tests/invariants.smt2
; Each P checks the NEGATION of a theorem. Each C requests a counterexample.
; Constants are arbitrary. Assertions within a push cannot affect later queries.
(set-option :timeout 5000)
(set-logic ALL)

; Scope keys are tuples. Work includes media type. -1 = absent, 0 = special season.
(declare-datatype Path ((path (work Int) (season Int) (episode Int))))
(define-fun inside ((p Path) (n Path)) Bool
  (and (= (work p) (work n))
       (or (= (season p) -1) (= (season p) (season n)))
       (or (= (episode p) -1) (= (episode p) (episode n)))))
(define-fun validPath ((n Path)) Bool
  (and (>= (season n) -1) (or (= (episode n) -1) (and (>= (season n) 0) (> (episode n) 0)))))
(define-fun parent ((n Path)) Path
  (path (work n) (ite (= (episode n) -1) -1 (season n)) -1))
(declare-const p Path) (declare-const n Path) (declare-const t Path)
(echo "P01")
(push) (assert (and (inside p n) (inside n t) (not (inside p t)))) (check-sat) (pop)
(echo "P02")
(push) (assert (and (inside p n) (inside n p) (distinct n p))) (check-sat) (pop)
; family() reaches its own work in at most two steps. Roots stay fixed in this model.
(echo "P03")
(push) (assert (and (validPath n)
  (or (not (inside (parent n) n)) (not (validPath (parent n)))
      (distinct (parent (parent n)) (path (work n) -1 -1)))))
(check-sat) (pop)

; Actor mode, after the work-level credit filter. portrait requires its own identity.
(declare-datatype Kind ((art) (preview) (feature) (still) (portrait) (other)))
(declare-const k Kind) (declare-const credit Bool) (declare-const guest Bool)
(declare-const onlyGuest Bool) (declare-const same Bool) (declare-const allHere Bool)
(declare-const person Bool) (declare-const inventory Bool)
(define-fun ep () Bool (> (episode n) 0))
(define-fun credited () Bool (ite onlyGuest guest (or credit guest)))
(define-fun localActor () Bool
  (ite (= k portrait) (and person (not onlyGuest))
    (ite ep credited (or (= k art) (and (= (season n) -1) (= k preview))))))
(define-fun matchActor () Bool (and localActor (or (not same) (and ep allHere))))
(define-fun actorView () Bool (or inventory matchActor))
(echo "P04")
(push) (assert (and (validPath n) (not inventory) actorView (or (= k feature) (= k still))
  (or (not ep) (not credited)))) (check-sat) (pop)
(echo "P05")
(push) (assert (and (validPath n) (not same) (not ep)
  (or (= k art) (and (= k preview) (= (season n) -1))) (not matchActor))) (check-sat) (pop)
(echo "P06")
(push) (assert (and same matchActor (or (not ep) (not allHere)))) (check-sat) (pop)
(echo "P07")
(push) (assert (and (= k portrait) matchActor (or onlyGuest (not person)))) (check-sat) (pop)
(echo "C01")
(push) (assert (and (= n (path 1 1 2)) (= k still) actorView (not credited) (not same)))
(check-sat) (get-value (inventory matchActor)) (pop)

; A set is a characteristic function over arbitrary integer keys.
; Item keys are disjoint for documents and (file, owner, usage) tuples.
(define-sort S () (Array Int Bool))
(define-fun empty () S ((as const S) false))
(define-fun cap ((a S) (b S)) S ((_ map and) a b))
(define-fun cup ((a S) (b S)) S ((_ map or) a b))
(define-fun diff ((a S) (b S)) S (cap a ((_ map not) b)))
(define-fun subset ((a S) (b S)) Bool (= empty (diff a b)))
(declare-const hits S) (declare-const visible S) (declare-const batch S)
(declare-const branch S) (declare-const category S) (declare-const otherBatch S)
(define-fun choice ((h S) (v S) (b S)) S
  (ite (= (cap b v) empty) h (cap b v)))
(define-fun clicked () S (cup batch (cap hits branch)))
(echo "P08")
(push) (assert (or (not (subset (cap (cap hits category) branch) hits))
  (distinct (cap (cap hits category) branch) (cap (cap hits branch) category))))
(check-sat) (pop)
(echo "P09")
(push) (assert (not (subset (choice hits hits batch) hits))) (check-sat) (pop)
(echo "P10")
(push) (assert (distinct (choice hits visible batch)
  (choice hits visible (cup batch (diff otherBatch visible))))) (check-sat) (pop)
(echo "P11")
(push) (assert (distinct (choice hits hits (cup batch hits)) hits)) (check-sat) (pop)
(echo "P12")
(push) (assert (or (not (subset (cap hits branch) (choice hits hits clicked)))
  (distinct (diff clicked branch) (diff batch branch)))) (check-sat) (pop)
; Empty current selection uses the current hits even with broader inventory visible.
(echo "P13")
(push) (assert (distinct (choice hits visible empty) hits)) (check-sat) (pop)
; Restricting the category can lose all the explicit picks and activate fallback.
(define-fun one ((i Int)) S (store empty i true))
(declare-const before Bool) (declare-const after Bool)
(echo "C02")
(push) (assert (= hits (cup (one 1) (one 2)))) (assert (= batch (one 1)))
(assert (= category (one 2)))
(assert (not (subset (choice (cap hits category) (cap hits category) batch) (choice hits hits batch))))
(assert (= before (select (choice hits hits batch) 2)))
(assert (= after (select (choice (cap hits category) (cap hits category) batch) 2)))
(check-sat) (get-value (before after)) (pop)

; Cumulative selection and a frozen export draft are separate.
(define-fun unpick ((b S) (others S) (remove S)) S
  (diff (cup b others) (diff remove others)))
(echo "P14")
(push) (assert (distinct (unpick batch otherBatch branch) (cup (diff batch branch) otherBatch)))
(check-sat) (pop)
; Dropping the sole old batch before removing a duplicate pick loses provenance.
(echo "C03")
(push) (assert (= batch (one 7))) (assert (= otherBatch (one 7)))
(assert (distinct (unpick batch empty batch) (unpick batch otherBatch batch)))
(check-sat) (get-value ((select (unpick batch empty batch) 7)
  (select (unpick batch otherBatch batch) 7))) (pop)
(declare-const base S) (declare-const edited S) (declare-const restoreOther S)
(define-fun restore ((draft S) (previous S) (target S)) S
  (cup (diff draft target) (cap previous target)))
(echo "P15")
(push) (assert (distinct (restore (cup base branch) base branch) base)) (check-sat) (pop)
(echo "P16")
(push) (assert (= (diff edited branch) (diff base branch)))
(assert (distinct (restore edited base branch) base)) (check-sat) (pop)
(echo "P17")
(push) (assert (= empty (cap branch restoreOther)))
(assert (distinct (restore (cup edited restoreOther) base branch)
  (cup (restore edited base branch) restoreOther))) (check-sat) (pop)
; Non-expanded changes in a draft are confined to the frozen base.
(echo "P18")
(push) (assert (subset edited base))
(assert (not (subset (cup (diff edited otherBatch) (cap base branch)) base))) (check-sat) (pop)

; These sets now index episodes. present contains episodes with at least one
; qualifying feature, alternatives A and B may cover disjoint episodes.
(declare-const required S) (declare-const A S) (declare-const B S)
(declare-const known Bool)
(define-fun complete ((present S)) Bool (and known (= (diff required present) empty)))
(echo "P19")
(push) (assert (and (complete A) (not (complete (cup A B))))) (check-sat) (pop)
(echo "P20")
(push) (assert (and (complete (cup A B))
  (or (not known) (distinct (diff required A) (cap B (diff required A)))))) (check-sat) (pop)
(echo "C04")
(push) (assert (= required (cup (one 1) (one 2))))
(assert (and (complete (cup A B)) (not (complete A)) (not (complete B))))
(check-sat) (get-value ((select A 1) (select A 2) (select B 1) (select B 2))) (pop)

; Uniform replacement only changes scoped feature-file uses.
(declare-const films S) (declare-const version S)
(define-fun replaceable () S (cap branch films))
(define-fun uniform () S (cup (diff batch replaceable) (cap (cap hits replaceable) version)))
(echo "P21")
(push) (assert (or (distinct (diff uniform replaceable) (diff batch replaceable))
  (not (subset (cap uniform replaceable) (cap hits version))))) (check-sat) (pop)
; A movie/series preview and any non-feature item must survive a version change.
(declare-const key Int)
(echo "P22")
(push) (assert (not (select films key)))
(assert (distinct (select uniform key) (select batch key))) (check-sat) (pop)

; Apply every predicate to a single usage before projecting to files.
; F and G can stand for formats and resolutions or categories and scopes.
(declare-const F S) (declare-const G S) (declare-const usesOfFile S)
(define-fun present ((x S)) Bool (distinct (cap x usesOfFile) empty))
(echo "P23")
(push) (assert (and (present (cap F G)) (not (and (present F) (present G))))) (check-sat) (pop)
(echo "C05")
(push) (assert (= usesOfFile (cup (one 1) (one 2))))
(assert (and (present F) (present G) (not (present (cap F G)))))
(check-sat) (get-value ((select F 1) (select F 2) (select G 1) (select G 2))) (pop)

; Count per-file increments. First use creates one file, later uses only add CSV rows.
(declare-const prevUses Int) (declare-const docs Int)
(define-fun fileCount ((u Int)) Int (ite (> u 0) 1 0))
(define-fun rows ((u Int)) Int (+ docs u))
(define-fun items ((u Int)) Int (+ docs (fileCount u)))
(echo "P24")
(push) (assert (>= prevUses 0))
(assert (or (distinct (rows 0) (items 0))
  (distinct (- (rows (+ prevUses 1)) (items (+ prevUses 1)))
    (+ (- (rows prevUses) (items prevUses)) (fileCount prevUses))))) (check-sat) (pop)
(echo "C06")
(push) (assert (and (= prevUses 2) (= docs 0) (distinct (rows prevUses) (items prevUses))))
(check-sat) (get-value ((rows prevUses) (items prevUses))) (pop)

; Selected fields plus mandatory JSON references only. Source URLs are not fields.
(declare-const allowed S) (declare-const picked S) (declare-const refs S)
(define-fun csv () S (cap allowed picked))
(define-fun jsonKeys () S (cup csv refs))
(echo "P25")
(push) (assert (or (not (subset (diff jsonKeys refs) picked))
  (not (subset jsonKeys (cup allowed refs))))) (check-sat) (pop)
(echo "P26")
(push) (assert (and (not (select allowed key)) (not (select refs key)) (select jsonKeys key)))
(check-sat) (pop)
; Template: when only the public player's reference changes, the exported TOS key does not.
(declare-datatype Address ((absent) (demo (medium Int) (tmdb Int))))
(define-fun address ((m Int) (id Int) (bv Int) (selected Bool)) Address
  (ite selected (demo m id) absent))
(declare-const bv1 Int) (declare-const bv2 Int) (declare-const showAddress Bool)
(declare-const m1 Int) (declare-const m2 Int) (declare-const id1 Int) (declare-const id2 Int)
(echo "P27")
(push) (assert (or (distinct (address m1 id1 bv1 showAddress) (address m1 id1 bv2 showAddress))
  (distinct (= (address m1 id1 bv1 true) (address m2 id2 bv2 true))
            (and (= m1 m2) (= id1 id2))))) (check-sat) (pop)

; A file reused in a second context does not authorize that use. Contrast
; file-level grouping followed by expansion with usage-level selection.
(define-fun leak ((useSet S) (requested S)) S
  (ite (= (cap useSet requested) empty) empty (diff useSet requested)))
(declare-const spill Bool)
(echo "C07")
(push) (assert (= usesOfFile (cup (one 1) (one 2))))
(assert (= hits (one 1))) (assert (distinct (leak usesOfFile hits) empty))
(assert (= spill (select (leak usesOfFile hits) 2)))
(check-sat) (get-value (spill)) (pop)

; Legacy coverage looked only at a demonstration file's playback format.
; Current semantics: an unknown spec cannot certify a requested attribute.
(declare-const demoFile Bool) (declare-const hasSpec Bool)
(declare-const formatRequested Bool) (declare-const formatMatches Bool)
(define-fun unverified () Bool (and demoFile (not hasSpec)))
(define-fun legacy () Bool (or (not formatRequested) formatMatches))
(define-fun passed () Bool (and legacy (not (and formatRequested unverified))))
(echo "C08")
(push) (assert (and legacy (not passed)))
(check-sat) (get-value (demoFile hasSpec formatRequested formatMatches)) (pop)
(echo "P28")
(push) (assert (or (and (not formatRequested) (not passed))
  (and passed formatRequested (or unverified (not formatMatches))))) (check-sat) (pop)
; Membership of a dossier as an ancestor is not evidence of being selected.
(define-fun dataNeeded ((d Path) (u Path)) Bool
  (or (= d u) (= d (parent u)) (= d (parent (parent u)))))
(echo "P29")
(push) (assert (and (validPath n) (validPath p) (distinct (dataNeeded p n) (inside p n))))
(check-sat) (pop)
; A scope never contains a file from another work, even with duplicate season/episode numbers.
(echo "P30")
(push) (assert (and (dataNeeded p n)
  (or (distinct (work p) (work n)) (and (dataNeeded t p) (not (dataNeeded t n))))))
(check-sat) (pop)
