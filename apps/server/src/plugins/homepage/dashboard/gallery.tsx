import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { AssetPickerDialog, EditorContext, Photo, usePermissions } from './host.js';

export function Gallery({ entity, form }: { entity?: EditorContext['entity']; form: NonNullable<EditorContext['form']> }) {
    const [picking, setPicking] = useState(false);
    const [added, setAdded] = useState<Photo[]>([]);
    const [notice, setNotice] = useState('');
    const { hasPermissions } = usePermissions();
    const editable = hasPermissions(entity?.id ? ['UpdateCatalog','UpdateProduct'] : ['CreateCatalog','CreateProduct']);
    const [ids, featured] = useWatch({ control: form.control, name: ['assetIds', 'featuredAssetId'] });
    const photos = new Map([...added, ...(entity?.assets ?? []), entity?.featuredAsset]
        .filter(photo => photo != null).map(photo => [photo.id, photo]));
    const order = Array.from(new Set<string>(ids ?? entity?.assets?.map(a => a.id) ?? []));
    const cover = featured === undefined ? entity?.featuredAsset?.id : featured;
    const flags = { shouldDirty: true, shouldValidate: true };
    function update(next: string[], nextCover = cover) {
        setNotice('');
        form.setValue('assetIds', next, flags);
        if (nextCover !== cover) form.setValue('featuredAssetId', nextCover, flags);
    }
    function add(items: Photo[]) {
        const fresh = [...new Map(items.filter(p => p.type === 'IMAGE' && !order.includes(p.id))
            .map(p => [p.id,p])).values()];
        if (fresh.length + order.length > 3) {
            setNotice('Choose up to ' + (3 - order.length) + ' more. No changes made.');
            return;
        }
        if (fresh.length) {
            setAdded(previous => [...previous, ...fresh]);
            update([...order, ...fresh.map(photo => photo.id)], cover ?? fresh[0].id);
        }
        if (fresh.length < items.length) setNotice('Skipped duplicates or non-image files.');
    }
    function move(index: number, step: number) {
        const next = order.slice();
        next.splice(index + step, 0, next.splice(index, 1)[0]);
        update(next);
    }
    return <div className="mudan-gallery">
        <p>The first three images appear in this order. The featured image appears on catalog cards.</p>
        {cover && !order.includes(cover) && <p>Separate featured image · {photos.get(cover)?.name}</p>}
        <ol>{order.map((id,i) => {
            const photo = photos.get(id);
            return <li key={id}>
                {photo && <a href={photo.preview} target="_blank" rel="noreferrer" aria-label={'Preview image ' + (i+1)}>
                    <img src={photo.preview} alt={photo.name} /></a>}
                <div>
                    <strong>{i+1} · {id === cover ? 'Featured' : i < 3 ? 'Gallery' : 'Extra image'}</strong>
                    {editable && <>
                        {id !== cover && <button type="button" onClick={() => update(order,id)}>Make featured</button>}
                        <div className="mudan-gallery-buttons">
                            <button type="button" aria-label={'Move image ' + (i+1) + ' earlier'} disabled={!i}
                                onClick={() => move(i,-1)}>↑</button>
                            <button type="button" aria-label={'Move image ' + (i+1) + ' later'} disabled={i === order.length-1}
                                onClick={() => move(i,1)}>↓</button>
                            <button type="button" onClick={() => {
                                const next = order.filter(key => key !== id);
                                update(next, cover === id ? next[0] ?? null : cover);
                            }}>Remove</button>
                        </div>
                    </>}
                </div>
            </li>;
        })}</ol>
        {!order.length && <p>No images selected.</p>}
        {editable && order.length < 3 && <button type="button" className="mudan-add" onClick={() => setPicking(true)}>
            Choose images · {order.length}/3
        </button>}
        <span role="status">{notice}</span>
        {editable && picking && <AssetPickerDialog open multiSelect title="Choose product images"
            onClose={() => setPicking(false)} onSelect={add} />}
    </div>;
}
