import React, { useState, useEffect } from 'react';
import { FoodItem, Category } from '../../types';
import { api } from '../../api/client';
import {
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  Menu as MenuIcon,
  Tag,
} from 'lucide-react';

export const MenuManager: React.FC = () => {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showItemModal, setShowItemModal] = useState<boolean>(false);
  const [showCatModal, setShowCatModal] = useState<boolean>(false);

  const [newItem, setNewItem] = useState({
    name: '',
    description: '',
    price: 150,
    isVeg: true,
    isAvailable: true,
    categoryId: '',
    preparationTimeMinutes: 20,
  });

  const [newCatName, setNewCatName] = useState('');

  const fetchMenu = async () => {
    try {
      const restRes: any = await api.get('/restaurants/operator/me');
      if (restRes.success && restRes.restaurant) {
        const detailRes: any = await api.get(`/restaurants/${restRes.restaurant.id}`);
        if (detailRes.success) {
          setItems(detailRes.menuItems || []);
          setCategories(detailRes.categories || []);
        }
      }
    } catch (err) {
      console.error('Failed to load menu items:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMenu();
  }, []);

  const handleToggleAvailability = async (item: FoodItem) => {
    try {
      const nextAvailable = !item.is_available;
      const res: any = await api.put(`/restaurants/operator/items/${item.id}`, {
        ...item,
        isAvailable: nextAvailable,
      });
      if (res.success) {
        setItems(items.map((i) => (i.id === item.id ? { ...i, is_available: nextAvailable } : i)));
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update item availability');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      const res: any = await api.post('/restaurants/operator/categories', {
        name: newCatName.trim(),
        displayOrder: categories.length + 1,
      });
      if (res.success) {
        setNewCatName('');
        setShowCatModal(false);
        await fetchMenu();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create category');
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res: any = await api.post('/restaurants/operator/items', {
        ...newItem,
        price: Number(newItem.price),
        categoryId: newItem.categoryId || undefined,
      });
      if (res.success) {
        setShowItemModal(false);
        setNewItem({
          name: '',
          description: '',
          price: 150,
          isVeg: true,
          isAvailable: true,
          categoryId: '',
          preparationTimeMinutes: 20,
        });
        await fetchMenu();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create item');
    }
  };

  return (
    <div className="space-y-6 pb-20 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center space-x-2">
            <MenuIcon className="w-6 h-6 text-orange-500" />
            <span>Menu & Availability Manager</span>
          </h1>
          <p className="text-xs text-gray-500 font-medium">Add new dishes, manage pricing, and toggle instant stock status</p>
        </div>

        <div className="flex items-center space-x-2 self-start">
          <button
            onClick={() => setShowCatModal(true)}
            className="px-3.5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl transition flex items-center space-x-1"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Add Category</span>
          </button>
          <button
            onClick={() => setShowItemModal(true)}
            className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center space-x-1"
          >
            <Plus className="w-4 h-4" />
            <span>Add Food Item</span>
          </button>
        </div>
      </div>

      {/* Menu Items Table */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-400 uppercase font-black tracking-wider">
              <tr>
                <th className="p-4">Dish</th>
                <th className="p-4">Type</th>
                <th className="p-4">Price (₹)</th>
                <th className="p-4">Prep Time</th>
                <th className="p-4 text-center">In Stock Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-medium text-gray-700">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50/80 transition">
                  <td className="p-4">
                    <div className="font-bold text-gray-900 text-sm">{item.name}</div>
                    <p className="text-[11px] text-gray-400 truncate max-w-xs">{item.description}</p>
                  </td>
                  <td className="p-4">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        item.is_veg ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {item.is_veg ? 'VEG' : 'NON-VEG'}
                    </span>
                  </td>
                  <td className="p-4 font-black text-gray-900 text-sm">₹{item.price}</td>
                  <td className="p-4">{item.preparation_time_minutes || 20} mins</td>
                  <td className="p-4 text-center">
                    <button
                      onClick={() => handleToggleAvailability(item)}
                      className={`px-3 py-1.5 rounded-xl font-bold text-[11px] transition shadow-sm ${
                        item.is_available
                          ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                          : 'bg-gray-200 hover:bg-gray-300 text-gray-600'
                      }`}
                    >
                      {item.is_available ? 'Available' : 'Sold Out'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Item Modal */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">Add New Dish to Menu</h3>

            <form onSubmit={handleCreateItem} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Dish Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Paneer Butter Masala"
                  value={newItem.name}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Category</label>
                <select
                  value={newItem.categoryId}
                  onChange={(e) => setNewItem({ ...newItem, categoryId: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">Price (₹ INR)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newItem.price}
                    onChange={(e) => setNewItem({ ...newItem, price: parseFloat(e.target.value) })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">Dietary Type</label>
                  <select
                    value={newItem.isVeg ? 'true' : 'false'}
                    onChange={(e) => setNewItem({ ...newItem, isVeg: e.target.value === 'true' })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  >
                    <option value="true">Pure Veg</option>
                    <option value="false">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Description</label>
                <textarea
                  rows={2}
                  placeholder="Ingredients and culinary style..."
                  value={newItem.description}
                  onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600"
                >
                  Create Dish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xs w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">Add Menu Category</h3>

            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Category Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Starters, Biryani, Breads"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600"
                >
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
