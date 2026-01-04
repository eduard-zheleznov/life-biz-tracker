"""
Business Tracker - Backend API Tests
Tests for: Business CRUD, Team Members, Formula Indicators, History, Reference Values
"""
import pytest
import requests
import os
import uuid

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://lifespheretracker.preview.emergentagent.com')

# Test credentials - existing user for business tests
BIZ_USER = "bizuser"
BIZ_PASSWORD = "testpassword"


class TestBusinessCRUD:
    """Business CRUD operations tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            # Create user if doesn't exist
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            # Try login again
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_create_business(self, auth_headers):
        """Test creating a new business"""
        biz_name = f"Test Business {uuid.uuid4().hex[:6]}"
        response = requests.post(
            f"{BASE_URL}/api/businesses",
            headers=auth_headers,
            json={"name": biz_name}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == biz_name
        assert "id" in data
        assert "owner_id" in data
        assert "created_at" in data
        print(f"✓ Business created: {biz_name}")
        return data["id"]
    
    def test_get_businesses(self, auth_headers):
        """Test getting all businesses"""
        response = requests.get(f"{BASE_URL}/api/businesses", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Retrieved {len(data)} businesses")
        return data
    
    def test_update_business(self, auth_headers):
        """Test updating a business"""
        # Create business first
        biz_id = self.test_create_business(auth_headers)
        
        # Update it
        new_name = f"Updated Business {uuid.uuid4().hex[:6]}"
        response = requests.put(
            f"{BASE_URL}/api/businesses/{biz_id}",
            headers=auth_headers,
            json={"name": new_name}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == new_name
        print(f"✓ Business updated: {new_name}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)
    
    def test_delete_business(self, auth_headers):
        """Test deleting a business"""
        # Create business first
        biz_id = self.test_create_business(auth_headers)
        
        # Delete it
        response = requests.delete(
            f"{BASE_URL}/api/businesses/{biz_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        print("✓ Business deleted")
    
    def test_business_creates_default_spheres(self, auth_headers):
        """Test that creating a business creates 7 default spheres"""
        # Create business
        biz_id = self.test_create_business(auth_headers)
        
        # Get spheres for this business
        response = requests.get(
            f"{BASE_URL}/api/spheres?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        spheres = response.json()
        
        # Should have 7 default business spheres
        assert len(spheres) == 7
        sphere_names = [s["name"] for s in spheres]
        expected_spheres = [
            "Маркетинг",
            "Продажи",
            "Исполнение / продукт",
            "Поиск людей",
            "Делегирование, управление",
            "Финансы, бухгалтерия",
            "Стратегическое планирование"
        ]
        for expected in expected_spheres:
            assert expected in sphere_names, f"Missing sphere: {expected}"
        print(f"✓ Business has 7 default spheres: {sphere_names}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)


class TestBusinessMembers:
    """Business team members tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    @pytest.fixture
    def test_business_id(self, auth_headers):
        """Create a test business"""
        biz_name = f"Member Test Biz {uuid.uuid4().hex[:6]}"
        response = requests.post(
            f"{BASE_URL}/api/businesses",
            headers=auth_headers,
            json={"name": biz_name}
        )
        return response.json()["id"]
    
    def test_get_business_members(self, auth_headers, test_business_id):
        """Test getting business members"""
        response = requests.get(
            f"{BASE_URL}/api/businesses/{test_business_id}/members",
            headers=auth_headers
        )
        assert response.status_code == 200
        members = response.json()
        assert isinstance(members, list)
        # Should have at least the owner
        assert len(members) >= 1
        owner = next((m for m in members if m["role"] == "owner"), None)
        assert owner is not None
        assert owner["username"] == BIZ_USER
        print(f"✓ Retrieved {len(members)} members, owner: {owner['username']}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{test_business_id}", headers=auth_headers)
    
    def test_add_member_nonexistent_user(self, auth_headers, test_business_id):
        """Test adding a non-existent user as member"""
        response = requests.post(
            f"{BASE_URL}/api/businesses/{test_business_id}/members",
            headers=auth_headers,
            json={"username": "nonexistent_user_xyz_123", "permissions": {}}
        )
        assert response.status_code == 404
        print("✓ Non-existent user correctly rejected")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{test_business_id}", headers=auth_headers)
    
    def test_add_and_remove_member(self, auth_headers, test_business_id):
        """Test adding and removing a team member"""
        # Create a test user to add as member
        member_username = f"member_{uuid.uuid4().hex[:6]}"
        requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": member_username,
            "password": "testpass123",
            "workspaces": ["life"]
        })
        
        # Add member
        response = requests.post(
            f"{BASE_URL}/api/businesses/{test_business_id}/members",
            headers=auth_headers,
            json={"username": member_username, "permissions": {}}
        )
        assert response.status_code == 200
        member_data = response.json()
        assert member_data["username"] == member_username
        assert member_data["role"] == "member"
        member_id = member_data["id"]
        print(f"✓ Member added: {member_username}")
        
        # Remove member
        response = requests.delete(
            f"{BASE_URL}/api/businesses/{test_business_id}/members/{member_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        print("✓ Member removed")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{test_business_id}", headers=auth_headers)


class TestFormulaIndicators:
    """Formula-based indicators tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    @pytest.fixture
    def test_business_and_sphere(self, auth_headers):
        """Create a test business and get first sphere"""
        biz_name = f"Formula Test Biz {uuid.uuid4().hex[:6]}"
        biz_res = requests.post(
            f"{BASE_URL}/api/businesses",
            headers=auth_headers,
            json={"name": biz_name}
        )
        biz_id = biz_res.json()["id"]
        
        # Get first sphere
        spheres_res = requests.get(
            f"{BASE_URL}/api/spheres?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        sphere_id = spheres_res.json()[0]["id"]
        
        return {"business_id": biz_id, "sphere_id": sphere_id}
    
    def test_create_formula_indicator(self, auth_headers, test_business_and_sphere):
        """Test creating a formula-based indicator"""
        biz_id = test_business_and_sphere["business_id"]
        sphere_id = test_business_and_sphere["sphere_id"]
        
        # Create two manual indicators first
        ind1_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Leads",
                "sphere_id": sphere_id,
                "unit": "Штуки",
                "yearly_goal": 1000,
                "input_type": "manual",
                "quick_steps": [1, 5, 10],
                "order": 0
            }
        )
        ind1_id = ind1_res.json()["id"]
        
        ind2_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Sales",
                "sphere_id": sphere_id,
                "unit": "Штуки",
                "yearly_goal": 100,
                "input_type": "manual",
                "quick_steps": [1, 5, 10],
                "order": 1
            }
        )
        ind2_id = ind2_res.json()["id"]
        
        # Create formula indicator: Conversion Rate = Sales / Leads * 100
        formula = f"{{{ind2_id}}} / {{{ind1_id}}} * 100"
        formula_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Conversion Rate",
                "sphere_id": sphere_id,
                "unit": "%",
                "yearly_goal": 10,
                "input_type": "formula",
                "formula": formula,
                "formula_indicators": [ind1_id, ind2_id],
                "quick_steps": [],
                "order": 2
            }
        )
        assert formula_res.status_code == 200
        formula_data = formula_res.json()
        assert formula_data["input_type"] == "formula"
        assert formula_data["formula"] == formula
        print(f"✓ Formula indicator created: {formula_data['name']}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)
        return formula_data
    
    def test_formula_recalculation(self, auth_headers, test_business_and_sphere):
        """Test that formula indicators recalculate when dependencies change"""
        biz_id = test_business_and_sphere["business_id"]
        sphere_id = test_business_and_sphere["sphere_id"]
        
        # Create two manual indicators
        ind1_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Revenue",
                "sphere_id": sphere_id,
                "unit": "Рубли",
                "yearly_goal": 1000000,
                "input_type": "manual",
                "quick_steps": [1000, 5000, 10000],
                "order": 0
            }
        )
        ind1_id = ind1_res.json()["id"]
        
        ind2_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Expenses",
                "sphere_id": sphere_id,
                "unit": "Рубли",
                "yearly_goal": 500000,
                "input_type": "manual",
                "quick_steps": [1000, 5000, 10000],
                "order": 1
            }
        )
        ind2_id = ind2_res.json()["id"]
        
        # Create formula indicator: Profit = Revenue - Expenses
        formula = f"{{{ind1_id}}} - {{{ind2_id}}}"
        formula_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Profit",
                "sphere_id": sphere_id,
                "unit": "Рубли",
                "yearly_goal": 500000,
                "input_type": "formula",
                "formula": formula,
                "formula_indicators": [ind1_id, ind2_id],
                "quick_steps": [],
                "order": 2
            }
        )
        formula_id = formula_res.json()["id"]
        
        # Add values to manual indicators
        requests.post(
            f"{BASE_URL}/api/indicators/{ind1_id}/quick-add",
            headers=auth_headers,
            json={"value": 100000}
        )
        requests.post(
            f"{BASE_URL}/api/indicators/{ind2_id}/quick-add",
            headers=auth_headers,
            json={"value": 30000}
        )
        
        # Recalculate formulas
        recalc_res = requests.post(
            f"{BASE_URL}/api/indicators/recalculate-formulas?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        assert recalc_res.status_code == 200
        
        # Get indicators and check formula value
        indicators_res = requests.get(
            f"{BASE_URL}/api/indicators?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        indicators = indicators_res.json()
        formula_ind = next((i for i in indicators if i["id"] == formula_id), None)
        
        assert formula_ind is not None
        # Profit should be 100000 - 30000 = 70000
        assert formula_ind["accumulated_value"] == 70000
        print(f"✓ Formula recalculated correctly: Profit = {formula_ind['accumulated_value']}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)
    
    def test_cannot_quick_add_to_formula_indicator(self, auth_headers, test_business_and_sphere):
        """Test that quick-add is blocked for formula indicators"""
        biz_id = test_business_and_sphere["business_id"]
        sphere_id = test_business_and_sphere["sphere_id"]
        
        # Create a simple formula indicator
        ind1_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Base Value",
                "sphere_id": sphere_id,
                "unit": "Штуки",
                "yearly_goal": 100,
                "input_type": "manual",
                "quick_steps": [1, 5, 10],
                "order": 0
            }
        )
        ind1_id = ind1_res.json()["id"]
        
        formula_res = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Doubled Value",
                "sphere_id": sphere_id,
                "unit": "Штуки",
                "yearly_goal": 200,
                "input_type": "formula",
                "formula": f"{{{ind1_id}}} * 2",
                "formula_indicators": [ind1_id],
                "quick_steps": [],
                "order": 1
            }
        )
        formula_id = formula_res.json()["id"]
        
        # Try to quick-add to formula indicator - should fail
        response = requests.post(
            f"{BASE_URL}/api/indicators/{formula_id}/quick-add",
            headers=auth_headers,
            json={"value": 10}
        )
        assert response.status_code == 400
        print("✓ Quick-add correctly blocked for formula indicators")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)


class TestReferenceValues:
    """Reference value comparison tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    @pytest.fixture
    def test_business_and_sphere(self, auth_headers):
        """Create a test business and get first sphere"""
        biz_name = f"Reference Test Biz {uuid.uuid4().hex[:6]}"
        biz_res = requests.post(
            f"{BASE_URL}/api/businesses",
            headers=auth_headers,
            json={"name": biz_name}
        )
        biz_id = biz_res.json()["id"]
        
        spheres_res = requests.get(
            f"{BASE_URL}/api/spheres?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        sphere_id = spheres_res.json()[0]["id"]
        
        return {"business_id": biz_id, "sphere_id": sphere_id}
    
    def test_create_indicator_with_higher_better_reference(self, auth_headers, test_business_and_sphere):
        """Test creating indicator with 'higher is better' reference value"""
        biz_id = test_business_and_sphere["business_id"]
        sphere_id = test_business_and_sphere["sphere_id"]
        
        response = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Conversion Rate",
                "sphere_id": sphere_id,
                "unit": "%",
                "yearly_goal": 0,
                "input_type": "manual",
                "quick_steps": [0.1, 0.5, 1],
                "reference_value": 5.0,
                "reference_type": "higher_better",
                "order": 0
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["reference_value"] == 5.0
        assert data["reference_type"] == "higher_better"
        print(f"✓ Indicator with 'higher_better' reference created")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)
    
    def test_create_indicator_with_lower_better_reference(self, auth_headers, test_business_and_sphere):
        """Test creating indicator with 'lower is better' reference value"""
        biz_id = test_business_and_sphere["business_id"]
        sphere_id = test_business_and_sphere["sphere_id"]
        
        response = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": "Cost Per Lead",
                "sphere_id": sphere_id,
                "unit": "Рубли",
                "yearly_goal": 0,
                "input_type": "manual",
                "quick_steps": [10, 50, 100],
                "reference_value": 500.0,
                "reference_type": "lower_better",
                "order": 0
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["reference_value"] == 500.0
        assert data["reference_type"] == "lower_better"
        print(f"✓ Indicator with 'lower_better' reference created")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)


class TestHistory:
    """History save/restore tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_manual_save_history_life(self, auth_headers):
        """Test manual history save for life workspace"""
        response = requests.post(
            f"{BASE_URL}/api/history/save?workspace=life",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        print(f"✓ Life history saved: {data['id']}")
    
    def test_get_history_life(self, auth_headers):
        """Test getting history for life workspace"""
        response = requests.get(
            f"{BASE_URL}/api/history?workspace=life",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        if data:
            entry = data[0]
            assert "id" in entry
            assert "created_at" in entry
            assert "auto_save" in entry
            assert "snapshot" in entry
        print(f"✓ Retrieved {len(data)} history entries for life")
    
    def test_manual_save_history_business(self, auth_headers):
        """Test manual history save for business workspace"""
        # Create a business first
        biz_res = requests.post(
            f"{BASE_URL}/api/businesses",
            headers=auth_headers,
            json={"name": f"History Test Biz {uuid.uuid4().hex[:6]}"}
        )
        biz_id = biz_res.json()["id"]
        
        # Save history
        response = requests.post(
            f"{BASE_URL}/api/history/save?workspace=business&business_id={biz_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        print(f"✓ Business history saved: {data['id']}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/businesses/{biz_id}", headers=auth_headers)
    
    def test_restore_history(self, auth_headers):
        """Test restoring from history"""
        # Save current state
        save_res = requests.post(
            f"{BASE_URL}/api/history/save?workspace=life",
            headers=auth_headers
        )
        history_id = save_res.json()["id"]
        
        # Restore from history
        response = requests.post(
            f"{BASE_URL}/api/history/{history_id}/restore",
            headers=auth_headers
        )
        assert response.status_code == 200
        print(f"✓ History restored from: {history_id}")


class TestWorkspaceRegistration:
    """Test registration with workspace selection"""
    
    def test_register_with_life_only(self):
        """Test registration with life workspace only"""
        username = f"life_only_{uuid.uuid4().hex[:6]}"
        response = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": username,
            "password": "testpass123",
            "workspaces": ["life"]
        })
        assert response.status_code == 200
        data = response.json()
        assert data["user"]["workspaces"] == ["life"]
        print(f"✓ User registered with life workspace only")
    
    def test_register_with_business_only(self):
        """Test registration with business workspace only"""
        username = f"biz_only_{uuid.uuid4().hex[:6]}"
        response = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": username,
            "password": "testpass123",
            "workspaces": ["business"]
        })
        assert response.status_code == 200
        data = response.json()
        assert data["user"]["workspaces"] == ["business"]
        print(f"✓ User registered with business workspace only")
    
    def test_register_with_both_workspaces(self):
        """Test registration with both workspaces"""
        username = f"both_ws_{uuid.uuid4().hex[:6]}"
        response = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": username,
            "password": "testpass123",
            "workspaces": ["life", "business"]
        })
        assert response.status_code == 200
        data = response.json()
        assert "life" in data["user"]["workspaces"]
        assert "business" in data["user"]["workspaces"]
        print(f"✓ User registered with both workspaces")


class TestPeriodCalculation:
    """Test period calculation (Week X of 52, Month X of 12, etc.)"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": BIZ_USER,
            "password": BIZ_PASSWORD
        })
        if response.status_code != 200:
            reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD,
                "workspaces": ["life", "business"]
            })
            if reg_res.status_code == 200:
                return {"Authorization": f"Bearer {reg_res.json()['token']}"}
            response = requests.post(f"{BASE_URL}/api/auth/login", json={
                "username": BIZ_USER,
                "password": BIZ_PASSWORD
            })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_week_period(self, auth_headers):
        """Test week period calculation"""
        response = requests.get(
            f"{BASE_URL}/api/stats?workspace=life&period=week",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "week"
        assert data["period_total"] == 52
        assert 1 <= data["period_passed"] <= 52
        print(f"✓ Week {data['period_passed']} of {data['period_total']}")
    
    def test_month_period(self, auth_headers):
        """Test month period calculation"""
        response = requests.get(
            f"{BASE_URL}/api/stats?workspace=life&period=month",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "month"
        assert data["period_total"] == 12
        assert 1 <= data["period_passed"] <= 12
        print(f"✓ Month {data['period_passed']} of {data['period_total']}")
    
    def test_quarter_period(self, auth_headers):
        """Test quarter period calculation"""
        response = requests.get(
            f"{BASE_URL}/api/stats?workspace=life&period=quarter",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "quarter"
        assert data["period_total"] == 4
        assert 1 <= data["period_passed"] <= 4
        print(f"✓ Quarter {data['period_passed']} of {data['period_total']}")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
