import unittest
from unittest.mock import patch
import numpy as np
import compute
from compute import cluster, compare


def build(points):
    return cluster(dict(points=points, algorithm='compact-medoid-v1', compactDistance=.12, minSamples=5))


def match(a,b):
    return compare(dict(left=a['clusters'],right=b['clusters'],algorithm='compact-medoid-v1',
                        leftCoverage=a['retainedCoverage'],rightCoverage=b['retainedCoverage'],similarityFloor=.7))


class CompactTests(unittest.TestCase):
    def test_chain_cannot_merge_distant_endpoints(self):
        pts=[dict(text=str(i),vector=[np.cos(t),np.sin(t)],count=5) for i,t in enumerate([0,.4,.8])]
        r=build(pts)
        self.assertEqual(len(r['clusters']),2)
        for g in r['clusters']:
            ids=[int(t['text']) for t in g['tags']]
            for i in ids:
                for j in ids:
                    self.assertGreaterEqual(np.dot(pts[i]['vector'],pts[j]['vector']),.88-1e-12)

    def test_unknown_mass_never_matches_or_renormalizes(self):
        r=build([dict(text=str(i),vector=v.tolist(),count=5) for i,v in enumerate(np.eye(15))])
        self.assertEqual(len(r['clusters']),10)
        self.assertAlmostEqual(r['retainedCoverage'],2/3)
        self.assertAlmostEqual(match(r,r)['score'],2/3)
        self.assertAlmostEqual(sum(t['mass'] for t in match(r,r)['transport']),2/3)

    def test_actual_representatives_override_identical_centroids(self):
        def profile(rep):return dict(clusters=[dict(centroid=[1,0],representative=rep,share=1)],retainedCoverage=1)
        a,b=profile([1,0]),profile([0,1])
        self.assertEqual(match(a,b)['score'],0)
        self.assertAlmostEqual(match(a,a)['score'],1)

    def test_distribution_and_order_invariance(self):
        vectors=[[1,.01,0],[1,.1,0],[1,-.1,0],[0,0,1]]
        def make(weights):return [dict(text=str(i),vector=v,count=w) for i,(v,w) in enumerate(zip(vectors,weights))]
        a,b=build(make([3,2,5,9])),build(make([1,2,1,100]))
        self.assertEqual(len(a['clusters']),2)
        self.assertEqual(len(b['clusters']),1)
        self.assertAlmostEqual(match(a,b)['score'],9/19)
        self.assertAlmostEqual(match(a,b)['score'],match(b,a)['score'])
        self.assertEqual(a,build(list(reversed(make([3,2,5,9])))))

    def test_discarded_candidates_are_bounded(self):
        # Six stars whose centre has enough support but whose leaves are too
        # far apart to share a group: each yields a discarded candidate. A
        # real group follows them in anchor order.
        dims=14
        def unit(k,angle):
            v=np.zeros(dims); v[2*k]=np.cos(angle); v[2*k+1]=np.sin(angle); return v.tolist()
        pts=[]
        for k in range(6):
            pts.append(dict(text=f'a{k}-centre',vector=unit(k,0),count=3))
            pts.append(dict(text=f'a{k}-left',vector=unit(k,-.44),count=1))
            pts.append(dict(text=f'a{k}-right',vector=unit(k,.44),count=1))
        pts.append(dict(text='z-real',vector=unit(6,0),count=5))
        self.assertEqual([g['tags'][0]['text'] for g in build(pts)['clusters']],['z-real'])
        previous=compute.MAX_GROUP_ATTEMPTS
        try:
            compute.MAX_GROUP_ATTEMPTS=3
            self.assertEqual(build(pts)['clusters'],[],'stops after the attempt bound')
        finally:
            compute.MAX_GROUP_ATTEMPTS=previous

    def test_sparse_removals_only_expand_affected_blocks_again(self):
        # Three disjoint groups in three blocks, the last just one row.
        points = [dict(text=f'tag-{i:03}', vector=v.tolist(), count={0: 7, 128: 6, 256: 5}.get(i, 1))
                  for i, v in enumerate(np.eye(257))]
        with patch.object(np, 'unpackbits', wraps=np.unpackbits) as unpack:
            result = build(points)
        self.assertEqual([g['mass'] for g in result['clusters']], [7, 6, 5])
        # Exclude the 1-D unpack used for member selection. A full rescan
        # would expand every row four times, including after the last group.
        expanded = sum(call.args[0].shape[0] for call in unpack.call_args_list
                       if call.args[0].ndim == 2)
        self.assertLessEqual(expanded, 2 * len(points))

    def test_non_anchor_removal_changes_later_blocks(self):
        # 127--0--128--258 is a chain. Removing 128 with the first group
        # drops 258 below the next anchor, even though 0 never touched 258.
        vectors = np.eye(259)
        for i, angle in [(127, -.44), (0, 0), (128, .44), (258, .88)]:
            vectors[i] = 0
            vectors[i, :2] = np.cos(angle), np.sin(angle)
        points = [dict(text=f'tag-{i:03}', vector=v.tolist(),
                       count={0: 8, 127: 6, 128: 7, 129: 8, 258: 5}.get(i, 1))
                  for i, v in enumerate(vectors)]
        with patch.object(compute, 'MAX_GROUP_ATTEMPTS', 2):
            groups = build(points)['clusters']
        self.assertEqual([g['mass'] for g in groups], [15, 8])

    def test_discarded_member_in_last_partial_byte_changes_support(self):
        # The first candidate is too small to keep. Its member 258
        # nevertheless stops contributing to 128 for the next attempt.
        vectors = np.eye(259)
        for i, angle in [(124, -.44), (125, -.44), (126, -.44), (127, -.44),
                         (0, 0), (258, .44), (128, .88)]:
            vectors[i] = 0
            vectors[i, :2] = np.cos(angle), np.sin(angle)
        points = [dict(text=f'tag-{i:03}', vector=v.tolist(),
                       count={0: 2, 258: 2, 128: 4, 129: 5}.get(i, 1))
                  for i, v in enumerate(vectors)]
        with patch.object(compute, 'MAX_GROUP_ATTEMPTS', 2):
            groups = build(points)['clusters']
        self.assertEqual([g['mass'] for g in groups], [5])

    def test_large_removal_rescans_without_indexing_packed_columns(self):
        class TrackedGraph(np.ndarray):
            def __getitem__(self, index):
                if isinstance(index, tuple) and len(index) == 2 and isinstance(index[1], np.ndarray):
                    raise AssertionError('unbounded column gather')
                return super().__getitem__(index)

        points = [dict(text=f'tag-{i:03}') for i in range(130)]
        vectors = np.zeros((130, 2))
        vectors[:-1, 0] = vectors[-1, 1] = 1
        counts = np.ones(130)
        counts[-1] = 5
        graph = np.packbits(vectors @ vectors.T > .9, axis=1, bitorder='little').view(TrackedGraph)
        with patch.object(compute, 'MAX_GROUP_ATTEMPTS', 2):
            groups = compute.compact_groups(points, vectors, counts, graph, 5)
        self.assertEqual([g['mass'] for g in groups['clusters']], [129, 5])

    def test_support_is_recomputed_without_subtracting_rounded_totals(self):
        points = [dict(text=t, vector=[np.cos(a), np.sin(a)], count=w)
                  for t, a, w in [('centre', 0, 2**53), ('left', -.6, 5), ('right', .6, 8)]]
        groups = cluster(dict(points=points, algorithm='compact-medoid-v1',
                              compactDistance=.2, minSamples=5))['clusters']
        self.assertEqual([g['mass'] for g in groups], [2**53 + 8, 5])

    def test_empty_and_invalid(self):
        self.assertEqual(build([])['clusters'],[])
        with self.assertRaises(ValueError):build([dict(text='x',vector=[1,0],count=0)])

if __name__=='__main__':unittest.main()
